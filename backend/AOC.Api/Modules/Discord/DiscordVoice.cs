using System.Collections.Concurrent;
using System.Text.Json;
using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using Microsoft.EntityFrameworkCore;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Discord;

/// <summary>
/// What the game tells Discord. Two entry points, both fire-and-forget:
/// <see cref="PostApply"/> for anything that went through a live action (console, MCP,
/// round transitions) and <see cref="OnBuzz"/> for the player's buzz, which travels the
/// submit path instead.
/// </summary>
public interface IDiscordVoice
{
    /// <summary>Post-commit hook for every applied live action. No-op for other rounds.</summary>
    void PostApply(Guid matchId, string roundId, LiveRecord<JsonElement> record, LiveAction action);

    /// <summary>A player just buzzed: everyone back to audible, pending timer dropped.</summary>
    void OnBuzz(Guid matchId);
}

/// <summary>
/// Voice state for Về Đích Riêng (phase 2), per the owner's rule:
///
/// * "Đếm giờ" (<c>ve-dich.startClock</c>) → mute + deafen every seated contestant except
///   the current player (the one answering out loud, who is made audible explicitly so a
///   stale mute can never silence the speaker);
/// * a buzz (<c>ve-dich.buzz</c>) → everyone audible again;
/// * the 5 s buzz window ending with nobody buzzing → everyone audible again, on a timer;
/// * every way a question/turn/round can end → timer dropped + everyone audible (safety net:
///   a contestant must never be left muted when the console skips the buzz stage).
///
/// Three invariants, each pinned by a test:
/// 1. **Never blocks the game.** Every method returns void and does its work on a
///    background task; every Discord failure is logged and swallowed (4xx/429/network).
/// 2. **Never fails an action.** The hook runs after the commit and has no result.
/// 3. **Never leaks a mute.** The timer is per match, replaced on each schedule and
///    cancelled by buzz/resolve; the safety-net actions unmute unconditionally.
///
/// Known limitation (documented in the task): the timer lives in process memory, so a
/// restart while a buzz window is pending can leave the muted contestants muted until that
/// match's next action unmutes them (resolve/advance/round transition). No persistent state
/// in this wave.
/// </summary>
public sealed class DiscordVoice(
    IServiceScopeFactory scopes,
    DiscordRestClient client,
    ILogger<DiscordVoice> logger) : IDiscordVoice
{
    /// <summary>The window opened by <c>ve-dich.closeCurrentAnswer</c> — <c>BuzzWindowS = 5</c>.</summary>
    public static readonly TimeSpan BuzzWindow = TimeSpan.FromSeconds(5);

    private sealed class MatchVoice
    {
        public CancellationTokenSource? Timer;
    }

    private readonly ConcurrentDictionary<Guid, MatchVoice> matches = new();

    public void PostApply(Guid matchId, string roundId, LiveRecord<JsonElement> record, LiveAction action)
    {
        if (roundId != "ve-dich") return;
        if (!client.Enabled) return;

        switch (action)
        {
            case LiveAction.VeDichStartClock:
                if (AnswererOf(record) is { } answerer)
                    Dispatch($"mute others of {matchId}", token =>
                        MuteOthersAsync(matchId, answerer, token));
                break;

            case LiveAction.VeDichCloseCurrentAnswer:
                ScheduleUnmute(matchId, BuzzWindow);
                break;

            case LiveAction.VeDichBuzz:
                OnBuzz(matchId);
                break;

            // Safety net: every way the question, the turn or the round can end without
            // travelling through a buzz.
            case LiveAction.VeDichResolve:
            case LiveAction.VeDichEndRound:
            case LiveAction.VeDichAdvanceTurn:
            case LiveAction.VeDichSetTurn:
            case LiveAction.RoundWaiting:
            case LiveAction.RoundGoTo:
                CancelTimer(matchId);
                Dispatch($"unmute all of {matchId}", token =>
                    UnmuteAllAsync(matchId, token));
                break;
        }
    }

    public void OnBuzz(Guid matchId)
    {
        if (!client.Enabled) return;
        CancelTimer(matchId);
        Dispatch($"unmute all of {matchId} after a buzz", token => UnmuteAllAsync(matchId, token));
    }

    /// <summary>Schedule the "nobody buzzed" unmute. Exposed with an explicit delay for tests.</summary>
    public void ScheduleUnmute(Guid matchId, TimeSpan delay)
    {
        if (!client.Enabled) return;

        var state = matches.GetOrAdd(matchId, _ => new MatchVoice());
        lock (state)
        {
            state.Timer?.Cancel();
            state.Timer?.Dispose();
            var timer = new CancellationTokenSource();
            state.Timer = timer;
            _ = UnmuteAfterAsync(matchId, delay, timer.Token);
        }
    }

    public void CancelTimer(Guid matchId)
    {
        if (!matches.TryGetValue(matchId, out var state)) return;
        lock (state)
        {
            state.Timer?.Cancel();
            state.Timer?.Dispose();
            state.Timer = null;
        }
    }

    private async Task UnmuteAfterAsync(Guid matchId, TimeSpan delay, CancellationToken token)
    {
        try
        {
            await Task.Delay(delay, token);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        CancelTimer(matchId);
        await UnmuteAllAsync(matchId, CancellationToken.None);
    }

    /// <summary>Contestants seated in the match, keyed to their Discord id (null when unlinked).</summary>
    public async Task<List<(string UserId, string DiscordId)>> SeatedAsync(Guid matchId,
        CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AOCDbContext>();

        var match = await db.Matches.AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == matchId, cancellationToken);
        if (match is null) return [];

        var userIds = match.PlayersList
            .Where(seat => seat.Kind == "user" && Guid.TryParse(seat.UserId, out _))
            .Select(seat => Guid.Parse(seat.UserId))
            .Distinct()
            .ToList();
        if (userIds.Count == 0) return [];

        var linked = await db.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id) && u.DiscordId != null)
            .Select(u => new { u.Id, u.DiscordId })
            .ToListAsync(cancellationToken);

        return linked.Select(row => (row.Id.ToString(), row.DiscordId!)).ToList();
    }

    public async Task MuteOthersAsync(Guid matchId, string? keepAudibleUserId,
        CancellationToken cancellationToken)
    {
        var seated = await SeatedAsync(matchId, cancellationToken);

        foreach (var member in seated)
        {
            if (member.UserId == keepAudibleUserId) continue;
            await SafeAsync(() => client.SetMemberAsync(member.DiscordId, mute: true, deaf: true,
                cancellationToken), matchId, member.DiscordId);
        }

        // The speaker is made audible explicitly: a mute left over from an earlier question
        // (or from a restart) must not silence the person answering.
        foreach (var member in seated)
        {
            if (member.UserId != keepAudibleUserId) continue;
            await SafeAsync(() => client.SetMemberAsync(member.DiscordId, mute: false, deaf: false,
                cancellationToken), matchId, member.DiscordId);
        }
    }

    /// <summary>
    /// Idempotent and bounded (one PATCH per seated contestant): it runs on every buzz and
    /// on every safety net, deliberately without "am I muted?" bookkeeping — after a restart
    /// that bookkeeping would be empty and the mute would stick.
    /// </summary>
    public async Task UnmuteAllAsync(Guid matchId, CancellationToken cancellationToken)
    {
        var seated = await SeatedAsync(matchId, cancellationToken);
        foreach (var member in seated)
        {
            await SafeAsync(() => client.SetMemberAsync(member.DiscordId, mute: false, deaf: false,
                cancellationToken), matchId, member.DiscordId);
        }
    }

    /// <summary>Fire-and-forget: the game action has already committed and is never awaited.</summary>
    private void Dispatch(string what, Func<CancellationToken, Task> work) => _ = RunAsync(what, work);

    private async Task RunAsync(string what, Func<CancellationToken, Task> work)
    {
        try
        {
            await work(CancellationToken.None);
        }
        catch (Exception error)
        {
            // Failed delivery is swallowed: the show goes on (owner rule 1).
            logger.LogWarning(error, "discord voice update failed ({What})", what);
        }
    }

    private async Task SafeAsync(Func<Task> call, Guid matchId, string discordId)
    {
        try
        {
            await call();
        }
        catch (Exception error)
        {
            // A member not in a voice channel, a 429, a dead token — skip that member and
            // keep going. Mute state is best effort, never a game dependency.
            logger.LogWarning(error,
                "discord voice call failed for match {MatchId} member {DiscordId}", matchId, discordId);
        }
    }

    private static string? AnswererOf(LiveRecord<JsonElement> record)
    {
        try
        {
            if (LiveState.ParseRoundState("ve-dich", record.State) is not VeDichState state) return null;
            return state.Open?.Answerer;
        }
        catch
        {
            return null;
        }
    }
}
