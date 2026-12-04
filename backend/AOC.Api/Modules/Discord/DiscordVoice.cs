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

    /// <summary>False when the bot has no token: the announce endpoint refuses instead of lying.</summary>
    bool Enabled { get; }

    /// <summary>
    /// Post a channel message and hand back its id (Q1's manual announcement). Awaited, unlike
    /// the voice hooks, because the operator is waiting for the send to be remembered on the row.
    /// </summary>
    Task<string?> SendMessageAsync(string channelId, string content, CancellationToken cancellationToken);
}

/// <summary>
/// Voice state for Về Đích Riêng (phase 2) only, per the owner's rule:
///
/// * "Đếm giờ" (<c>ve-dich.startClock</c>) → server-mute + deafen
///   every seated contestant except the current player (the one answering out loud, who is
///   made audible explicitly so a stale mute can never silence the speaker);
/// * "Mở chuông" (<c>ve-dich.closeCurrentAnswer</c>) → the 5 s buzz window, then everyone
///   mic- and deafen-audible again on a timer;
/// * a buzz (<c>ve-dich.buzz</c>) → everyone audible again;
/// * every way a question/turn/round can end → timer dropped + everyone audible (safety net:
///   a contestant must never be left muted when the console skips the buzz stage).
///
/// Về Đích Chung (phase 1) is graded by the console's ticks, not spoken: nothing is muted
/// there, so the room stays audible while the operator reads each seat's verdict.
///
/// The guild to act in is the match's tournament's own (<c>tournaments.discord_guild_id</c>)
/// when set, else the env default (<c>DISCORD_GUILD_ID</c>); with no guild anywhere the
/// member PATCH is skipped and warned about — never attempted against a wrong server.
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
    /// <summary>The guild to act in (null = none configured anywhere) and the seats to act on.</summary>
    public sealed record VoiceScope(string? GuildId, List<(string UserId, string DiscordId)> Seated);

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
                // Only phase 2 is answered out loud around a muted room; phase 1 (Chung)
                // is ticked on the console and must never touch anyone's mic.
                if (PhaseOf(record) != 2) break;
                // Only the player answering out loud stays audible.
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

    /// <summary>Where to act and on whom: the guild (tournament's own, else the env default —
    /// null when neither exists) plus the contestants seated in the match, keyed to their
    /// Discord id (a contestant without a linked Discord id is skipped).</summary>
    public async Task<VoiceScope> ScopeAsync(Guid matchId, CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AOCDbContext>();

        var match = await db.Matches.AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == matchId, cancellationToken);
        if (match is null) return new VoiceScope(client.DefaultGuildId, []);

        // FirstOrDefaultAsync over a nullable column returns null both for "no tournament"
        // and "no guild set" — both mean the env default applies.
        var guildId = await db.Tournaments.AsNoTracking()
            .Where(t => t.Id == match.TournamentId)
            .Select(t => t.DiscordGuildId)
            .FirstOrDefaultAsync(cancellationToken);
        guildId ??= client.DefaultGuildId;

        var userIds = match.PlayersList
            .Where(seat => seat.Kind == "user" && Guid.TryParse(seat.UserId, out _))
            .Select(seat => Guid.Parse(seat.UserId))
            .Distinct()
            .ToList();
        if (userIds.Count == 0) return new VoiceScope(guildId, []);

        var linked = await db.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id) && u.DiscordId != null)
            .Select(u => new { u.Id, u.DiscordId })
            .ToListAsync(cancellationToken);

        return new VoiceScope(guildId,
            linked.Select(row => (row.Id.ToString(), row.DiscordId!)).ToList());
    }

    public Task MuteOthersAsync(Guid matchId, string? keepAudibleUserId,
        CancellationToken cancellationToken)
        => MuteAllButAsync(matchId,
            keepAudibleUserId is null
                ? new HashSet<string>(StringComparer.Ordinal)
                : new HashSet<string>(StringComparer.Ordinal) { keepAudibleUserId },
            cancellationToken);

    /// <summary>
    /// Mute + deafen everyone seated except <paramref name="keepAudible"/> — the player on
    /// a normal question (<c>startClock</c>).
    /// </summary>
    public async Task MuteAllButAsync(Guid matchId, IReadOnlySet<string> keepAudible,
        CancellationToken cancellationToken)
    {
        var voice = await ScopeAsync(matchId, cancellationToken);
        if (voice.GuildId is null)
        {
            WarnNoGuild(matchId);
            return;
        }

        foreach (var member in voice.Seated)
        {
            if (keepAudible.Contains(member.UserId)) continue;
            await SafeAsync(() => client.SetMemberAsync(voice.GuildId, member.DiscordId,
                mute: true, deaf: true, cancellationToken), matchId, member.DiscordId);
        }

        // Whoever may speak is made audible explicitly: a mute left over from an earlier
        // question (or from a restart) must not silence the person answering.
        foreach (var member in voice.Seated)
        {
            if (!keepAudible.Contains(member.UserId)) continue;
            await SafeAsync(() => client.SetMemberAsync(voice.GuildId, member.DiscordId,
                mute: false, deaf: false, cancellationToken), matchId, member.DiscordId);
        }
    }

    /// <summary>
    /// Idempotent and bounded (one PATCH per seated contestant): it runs on every buzz and
    /// on every safety net, deliberately without "am I muted?" bookkeeping — after a restart
    /// that bookkeeping would be empty and the mute would stick.
    /// </summary>
    public async Task UnmuteAllAsync(Guid matchId, CancellationToken cancellationToken)
    {
        var voice = await ScopeAsync(matchId, cancellationToken);
        if (voice.GuildId is null)
        {
            WarnNoGuild(matchId);
            return;
        }
        foreach (var member in voice.Seated)
        {
            await SafeAsync(() => client.SetMemberAsync(voice.GuildId, member.DiscordId,
                mute: false, deaf: false, cancellationToken), matchId, member.DiscordId);
        }
    }

    private void WarnNoGuild(Guid matchId) => logger.LogWarning(
        "discord voice skipped for match {MatchId}: no guild configured " +
        "(set DISCORD_GUILD_ID or the tournament's Discord guild)", matchId);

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

    private static int? PhaseOf(LiveRecord<JsonElement> record)
    {
        try
        {
            if (LiveState.ParseRoundState("ve-dich", record.State) is not VeDichState state) return null;
            return state.Phase;
        }
        catch
        {
            return null;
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
