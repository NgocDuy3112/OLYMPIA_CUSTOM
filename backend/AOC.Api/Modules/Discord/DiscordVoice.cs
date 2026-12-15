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
    /// <summary>Post-commit hook for every applied live action.</summary>
    void PostApply(Guid matchId, string roundId, LiveRecord<JsonElement> record, LiveAction action);

    /// <summary>A player just buzzed: that seat is the only one audible from here on.</summary>
    void OnBuzz(Guid matchId, string buzzerUserId);

    /// <summary>The match is over: nobody may be left muted in the voice channel.</summary>
    void OnMatchEnded(Guid matchId);

    /// <summary>False when the bot has no token: the announce endpoint refuses instead of lying.</summary>
    bool Enabled { get; }

    /// <summary>
    /// Post a channel message and hand back its id (Q1's manual announcement). Awaited, unlike
    /// the voice hooks, because the operator is waiting for the send to be remembered on the row.
    /// </summary>
    Task<string?> SendMessageAsync(string channelId, string content, CancellationToken cancellationToken);
}

/// <summary>
/// The contestants speak through Discord, so the bot is the mic gate: one seat may be audible at
/// a time, and that seat comes from the round state, never from an action name.
///
/// * Khởi động Riêng → the player whose run is active is the only one unmuted.
/// * Về Đích Riêng (phase 2) → while a question is open the answerer is audible, the buzz window
///   mutes everyone, and once someone buzzes only that buzzer is audible.
/// * Everywhere else (Khởi động Chung, Vượt chướng ngại vật, Giải mã, Về Đích Chung, picking
///   between questions) nobody speaks out loud: the room is left as it is, except that the round
///   ending — <c>roundGoTo</c>, <c>roundWaiting</c>, any <c>endRound</c> — and the match finishing
///   unmute everyone, so a contestant can never be left muted after the round they were in.
///
/// The guild to act in is the match's tournament's own (<c>tournaments.discord_guild_id</c>)
/// when set, else the env default (<c>DISCORD_GUILD_ID</c>); with no guild anywhere the
/// member PATCH is skipped and warned about — never attempted against a wrong server.
///
/// Camera is deliberately absent: Discord's API only exposes <c>mute</c>, <c>deaf</c> and
/// <c>channel_id</c> on a guild member — a bot cannot switch a contestant's camera off.
///
/// Invariants, each pinned by a test:
/// 1. **Never blocks the game.** Every method returns void and does its work on a
///    background task; every Discord failure is logged and swallowed (4xx/429/network).
/// 2. **Never fails an action.** The hook runs after the commit and has no result.
/// 3. **Never leaks a mute.** Round ends and match end unmute unconditionally.
/// 4. **No PATCH storms.** The last target per match is remembered, so an action that leaves
///    the same seat audible sends nothing. The memory is per process: after a restart the first
///    action of a match sends the full state again, which is how a stale mute gets healed.
/// </summary>
public sealed class DiscordVoice(
    IServiceScopeFactory scopes,
    DiscordRestClient client,
    ILogger<DiscordVoice> logger) : IDiscordVoice
{
    /// <summary>The guild to act in (null = none configured anywhere) and the seats to act on.</summary>
    public sealed record VoiceScope(string? GuildId, List<(string UserId, string DiscordId)> Seated);

    private const string FreeKey = "*";
    private const string SilentKey = "!";

    /// <summary>What the room should sound like after one action: free (everyone audible),
    /// silent (nobody), or only one seat. Keys dedupe PATCHes: the free and silent keys are
    /// constants, a speaker key is <c>u:{seat}</c>.</summary>
    private readonly record struct RoomPlan(string Key, string? Speaker)
    {
        public static RoomPlan Free { get; } = new(FreeKey, null);
        public static RoomPlan Silent { get; } = new(SilentKey, null);
        public static RoomPlan Only(string speaker) => new("u:" + speaker, speaker);
    }

    private readonly ConcurrentDictionary<Guid, string> lastTarget = new();

    public void PostApply(Guid matchId, string roundId, LiveRecord<JsonElement> record, LiveAction action)
    {
        if (!client.Enabled) return;

        if (IsRoundOver(action))
        {
            Apply(matchId, RoomPlan.Free);
            return;
        }

        if (roundId is not ("khoi-dong" or "ve-dich")) return;

        var plan = roundId == "khoi-dong" ? KhoiDongPlan(record) : VeDichPlan(record);
        Apply(matchId, plan);
    }

    public bool Enabled => client.Enabled;

    public Task<string?> SendMessageAsync(string channelId, string content,
        CancellationToken cancellationToken)
        => client.SendMessageAsync(channelId, content, cancellationToken);

    public void OnBuzz(Guid matchId, string buzzerUserId)
    {
        if (!client.Enabled) return;
        if (string.IsNullOrEmpty(buzzerUserId)) return;
        Apply(matchId, RoomPlan.Only(buzzerUserId));
    }

    public void OnMatchEnded(Guid matchId)
    {
        if (!client.Enabled) return;
        lastTarget.TryRemove(matchId, out _);
        Dispatch($"unmute all of {matchId} at match end", token => UnmuteAllAsync(matchId, token));
    }

    /// <summary>
    /// Bring the room to the plan's state. Sends nothing when the match is already in it.
    /// </summary>
    private void Apply(Guid matchId, RoomPlan plan)
    {
        if (lastTarget.TryGetValue(matchId, out var previous) && previous == plan.Key) return;
        lastTarget[matchId] = plan.Key;

        if (plan.Speaker is { } speaker)
            Dispatch($"mute others of {matchId}", token => MuteOthersAsync(matchId, speaker, token));
        else if (plan.Key == SilentKey)
            Dispatch($"mute all of {matchId}",
                token => MuteAllButAsync(matchId, new HashSet<string>(), token));
        else
            Dispatch($"unmute all of {matchId}", token => UnmuteAllAsync(matchId, token));
    }

    private static bool IsRoundOver(LiveAction action) => action switch
    {
        LiveAction.RoundWaiting or LiveAction.RoundGoTo => true,
        LiveAction.KhoiDongEndRound or LiveAction.VeDichEndRound => true,
        LiveAction.ButPhaEndRound or LiveAction.GiaiMaEndRound => true,
        _ => false
    };

    private static RoomPlan KhoiDongPlan(LiveRecord<JsonElement> record)
    {
        try
        {
            if (LiveState.ParseRoundState("khoi-dong", record.State) is not KhoiDongState state)
                return RoomPlan.Free;
            if (state.Flow != Flow.rieng || state.Ended) return RoomPlan.Free;
            var active = KhoiDongRound.ActivePlayerId(state);
            return string.IsNullOrEmpty(active) ? RoomPlan.Free : RoomPlan.Only(active);
        }
        catch
        {
            return RoomPlan.Free;
        }
    }

    private static RoomPlan VeDichPlan(LiveRecord<JsonElement> record)
    {
        try
        {
            if (LiveState.ParseRoundState("ve-dich", record.State) is not VeDichState state)
                return RoomPlan.Free;
            if (state.Ended || state.Phase != 2) return RoomPlan.Free;
            if (state.Open is not { } open) return RoomPlan.Silent;
            var window = open.Window;
            if (window.Mode == AnswerMode.Buzz)
                return string.IsNullOrEmpty(window.Buzzer) ? RoomPlan.Silent : RoomPlan.Only(window.Buzzer);
            return string.IsNullOrEmpty(open.Answerer) ? RoomPlan.Silent : RoomPlan.Only(open.Answerer);
        }
        catch
        {
            return RoomPlan.Free;
        }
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
    /// Mute + deafen everyone seated except <paramref name="keepAudible"/>.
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

        foreach (var member in voice.Seated)
        {
            if (!keepAudible.Contains(member.UserId)) continue;
            await SafeAsync(() => client.SetMemberAsync(voice.GuildId, member.DiscordId,
                mute: false, deaf: false, cancellationToken), matchId, member.DiscordId);
        }
    }

    /// <summary>
    /// Idempotent and bounded (one PATCH per seated contestant): it runs on every way a round
    /// can end, deliberately without "am I muted?" bookkeeping — after a restart that
    /// bookkeeping would be empty and the mute would stick.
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
            logger.LogWarning(error,
                "discord voice call failed for match {MatchId} member {DiscordId}", matchId, discordId);
        }
    }
}
