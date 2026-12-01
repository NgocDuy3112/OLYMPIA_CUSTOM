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

    /// <summary>False when the bot has no token/guild: the announce endpoint refuses instead of lying.</summary>
    bool Enabled { get; }

    /// <summary>
    /// Post a channel message and hand back its id (Q1's manual announcement). Awaited, unlike
    /// the voice hooks, because the operator is waiting for the send to be remembered on the row.
    /// </summary>
    Task<string?> SendMessageAsync(string channelId, string content, CancellationToken cancellationToken);
}

/// <summary>
/// Voice state for Về Đích Riêng (phase 2), per the owner's rule:
///
/// * "Đếm giờ" (<c>ve-dich.startClock</c>) on a **normal** question → server-mute + deafen
///   every seated contestant except the current player (the one answering out loud, who is
///   made audible explicitly so a stale mute can never silence the speaker);
/// * "Đếm giờ" on an **ASSIGN duel** → nothing is muted: the two duelists talk to each other
///   while they race, and anyone a previous question muted is made audible again;
/// * "Mở chuông" (<c>ve-dich.closeCurrentAnswer</c>) → the 5 s buzz window, then everyone
///   mic- and deafen-audible again on a timer;
/// * a buzz (<c>ve-dich.buzz</c>) → everyone audible again;
/// * every way a question/turn/round can end → timer dropped + everyone audible (safety net:
///   a contestant must never be left muted when the console skips the buzz stage).
///
/// Camera is deliberately absent: Discord's API only exposes <c>mute</c>, <c>deaf</c> and
/// <c>channel_id</c> on a guild member — a bot cannot switch a contestant's camera off.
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
                // An ASSIGN duel is not silenced at all: the two duelists talk to each other
                // while they race, so the room stays audible. Anyone a previous question muted
                // is made audible again here, so a duel can never inherit a stale mute.
                if (IsDuel(record))
                {
                    CancelTimer(matchId);
                    Dispatch($"unmute all of {matchId} for a duel", token =>
                        UnmuteAllAsync(matchId, token));
                    break;
                }
                // A normal question: only the player answering out loud stays audible.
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
            case LiveAction.VeDichCloseQuestion:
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

    public bool Enabled => client.Enabled;

    public Task<string?> SendMessageAsync(string channelId, string content,
        CancellationToken cancellationToken)
        => client.SendMessageAsync(channelId, content, cancellationToken);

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

    public Task MuteOthersAsync(Guid matchId, string? keepAudibleUserId,
        CancellationToken cancellationToken)
        => MuteAllButAsync(matchId,
            keepAudibleUserId is null
                ? new HashSet<string>(StringComparer.Ordinal)
                : new HashSet<string>(StringComparer.Ordinal) { keepAudibleUserId },
            cancellationToken);

    /// <summary>
    /// Mute + deafen everyone seated except <paramref name="keepAudible"/> — one player on a
    /// normal question (<c>startClock</c>), two on an ASSIGN duel (<c>reveal</c>).
    /// </summary>
    public async Task MuteAllButAsync(Guid matchId, IReadOnlySet<string> keepAudible,
        CancellationToken cancellationToken)
    {
        var seated = await SeatedAsync(matchId, cancellationToken);

        foreach (var member in seated)
        {
            if (keepAudible.Contains(member.UserId)) continue;
            await SafeAsync(() => client.SetMemberAsync(member.DiscordId, mute: true, deaf: true,
                cancellationToken), matchId, member.DiscordId);
        }

        // Whoever may speak is made audible explicitly: a mute left over from an earlier
        // question (or from a restart) must not silence the person answering.
        foreach (var member in seated)
        {
            if (!keepAudible.Contains(member.UserId)) continue;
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

    /// <summary>True when the open question is an ASSIGN duel (<c>BuzzPair</c>): those are
    /// never muted, so this is the one thing the clock press needs to know.</summary>
    private static bool IsDuel(LiveRecord<JsonElement> record)
    {
        try
        {
            if (LiveState.ParseRoundState("ve-dich", record.State) is not VeDichState state) return false;
            var window = state.Open?.Window;
            return window is not null
                && window.Mode == AnswerMode.Buzz
                && window.Eligibility == AnswerEligibility.Pair;
        }
        catch
        {
            return false;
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
