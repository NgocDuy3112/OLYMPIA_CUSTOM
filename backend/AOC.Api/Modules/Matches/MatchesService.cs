using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Matches;

public sealed class MatchesService(AOCDbContext db, MatchAssemblyService assembly)
{
    public sealed record MatchScope(TournamentEntity Tournament, MatchEntity Match);


    public async Task<TournamentEntity> RequireTournamentAsync(Guid tournamentId)
        => await db.Tournaments.AsNoTracking()
               .FirstOrDefaultAsync(t => t.Id == tournamentId)
           ?? throw new MatchError(MatchErrorCode.NOT_FOUND, $"tournament {tournamentId} not found");

    public async Task<MatchScope> RequireMatchScopeAsync(string tournamentId, string matchId)
    {
        var tournament = await RequireTournamentAsync(Guid.Parse(tournamentId));
        var match = await GetMatchAsync(tournamentId, matchId);
        return new MatchScope(tournament, match);
    }

    public async Task<MatchEntity> GetMatchAsync(string tournamentId, string matchId)
        => await FindMatchAsync(Guid.Parse(tournamentId), Guid.Parse(matchId))
           ?? throw new MatchError(MatchErrorCode.NOT_FOUND, $"match {matchId} not found");

    public async Task<MatchEntity> GetMatchByIdAsync(string matchId)
        => await db.Matches.AsNoTracking()
               .FirstOrDefaultAsync(m => m.Id == Guid.Parse(matchId))
           ?? throw new MatchError(MatchErrorCode.NOT_FOUND, $"match {matchId} not found");

    private Task<MatchEntity?> FindMatchAsync(Guid tournamentId, Guid matchId)
        => db.Matches.AsNoTracking().FirstOrDefaultAsync(m =>
            m.Id == matchId && m.TournamentId == tournamentId);


    private static void AssertRoundConfigKeys(TournamentEntity tournament, Dictionary<string, RoundConfig> roundConfigs)
    {
        var roundIds = tournament.RoundsList.Select(r => r.Id).ToHashSet();
        var unknown = roundConfigs.Keys.Where(id => !roundIds.Contains(id)).ToList();
        if (unknown.Count > 0)
            throw new MatchError(MatchErrorCode.VALIDATION,
                "roundConfigs contains rounds that are not part of this tournament",
                unknown.Select(id => $"unknown round id \"{id}\"").ToList());
    }

    /// <summary>
    /// A match may be created with an empty or partial seat list and filled in before it
    /// starts — the desk hears who is playing later. What has to hold now is that a list can
    /// never ask for more seats than the format plays and that no two seats share a seed;
    /// the exact count is checked when the match goes LIVE, together with its questions.
    /// </summary>
    private static void AssertSeats(List<Seat> players, TournamentFormat format)
    {
        var max = format.AllowedSeatCounts().Max();
        if (players.Count > max)
            throw new MatchError(MatchErrorCode.VALIDATION,
                $"at most {max} seats, got {players.Count}");

        var seeds = players.Select(s => s.Seed).ToList();
        if (seeds.Distinct().Count() != seeds.Count)
            throw new MatchError(MatchErrorCode.VALIDATION, "seat seeds must be unique");
    }


    public async Task<MatchEntity> CreateMatchAsync(string tournamentId, MatchSchemas.CreateMatchInput input)
    {
        var tid = Guid.Parse(tournamentId);
        var tournament = await RequireTournamentAsync(tid);

        var stages = tournament.StagesList;
        if (stages.Count == 0)
            throw new MatchError(MatchErrorCode.NOT_READY,
                "this tournament has no stages yet — add them before creating matches");
        if (!stages.Any(s => s.Id == input.StageId))
            throw new MatchError(MatchErrorCode.VALIDATION,
                $"the stage \"{input.StageId}\" is not one of this tournament's stages",
                stages.Select(s => s.Id).ToList());

        var given = input.RoundConfigs ?? new Dictionary<string, RoundConfig>();
        var hasRules = tournament.RoundRulesMap is { Count: > 0 };

        Dictionary<string, RoundConfig> roundConfigs;
        if (given.Count > 0)
        {
            roundConfigs = given;
        }
        else if (hasRules)
        {
            roundConfigs = StageInputs.TournamentRoundConfigs(tournament);
        }
        else
        {
            roundConfigs = AocRulebook.ResolveRoundRules(tournament.RoundsList, tournament.RoundRulesMap);
        }

        if (roundConfigs.Count > 0) AssertRoundConfigKeys(tournament, roundConfigs);
        if (input.Players is not null) AssertSeats(input.Players, tournament.FormatValue);

        var questions = await assembly.BuildQuestionsAsync(
            tournament, roundConfigs, input.Questions ?? []);

        var row = new MatchEntity
        {
            TournamentId = tid,
            StageId = input.StageId,
            Slot = input.Slot,
            Label = input.Label,
            ScheduledAt = input.ScheduledAt is { Length: > 0 } scheduled
                ? DateTime.Parse(scheduled, null,
                    System.Globalization.DateTimeStyles.AdjustToUniversal
                    | System.Globalization.DateTimeStyles.AssumeUniversal)
                : null,
            Status = MatchStatus.UPCOMING,
            Players = JsonDefaults.Serialize(input.Players ?? []),
            RoundConfigs = JsonDefaults.Serialize(roundConfigs),
            Questions = JsonDefaults.Serialize(questions),
            Live = null,
            Discord = null
        };
        db.Matches.Add(row);
        await db.SaveChangesAsync();
        return row;
    }

    public async Task<PageResult<MatchSummary>> ListMatchesAsync(
        string tournamentId, string? statusFilter, Page page)
    {
        var tid = Guid.Parse(tournamentId);
        var query = db.Matches.AsNoTracking()
            .Where(m => m.TournamentId == tid);
        if (statusFilter is not null)
        {
            var status = Enum.Parse<MatchStatus>(statusFilter);
            query = query.Where(m => m.Status == status);
        }

        var total = await query.CountAsync();
        // A match with no time yet keeps its place at the end instead of the top
        // (PostgreSQL orders NULLs first, which would float every unscheduled row up).
        var items = await query
            .OrderBy(m => m.ScheduledAt == null)
            .ThenBy(m => m.ScheduledAt)
            .ThenBy(m => m.Id)
            .Skip(page.Offset)
            .Take(page.Limit)
            .ToListAsync();

        // The portal's "Điều khiển" button greys out while another desk holds a live lease,
        // so the page needs the holder's name and whether that lease is still fresh.
        var holders = items
            .Where(m => m.ControllerId is not null)
            .Select(m => m.ControllerId!.Value)
            .Distinct()
            .ToList();
        var holderNames = await db.Users.AsNoTracking()
            .Where(u => holders.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.DisplayName);

        var rows = items
            .Select(m => MatchSummary.Of(m,
                m.ControllerId is { } holder ? holderNames.GetValueOrDefault(holder) : null))
            .ToList();
        return Pagination.Result(rows, total, page);
    }


    public async Task<MatchEntity> UpdateMatchAsync(string tournamentId, string matchId, MatchSchemas.UpdateMatchInput patch)
    {
        var existing = await GetMatchAsync(tournamentId, matchId);

        // Q2: a live match still needs its clock and its Discord channels fixed. Only the fields
        // that shape the competition (seats, questions, rules, name, stage) freeze at LIVE, and
        // a mixed payload freezes with them: a patch carrying `label` AND `scheduledAt` is refused.
        var editsCompetition = patch.HasStageId || patch.HasLabel || patch.HasPlayers
            || patch.HasRoundConfigs;
        var editsConfig = patch.HasDiscord || patch.HasScheduledAt;
        if (existing.Status == MatchStatus.FINISHED && editsConfig)
            throw new MatchError(MatchErrorCode.IMMUTABLE,
                $"match {matchId} is {existing.Status} and can no longer be edited");
        if (existing.Status != MatchStatus.UPCOMING && editsCompetition)
            throw new MatchError(MatchErrorCode.IMMUTABLE,
                $"match {matchId} is {existing.Status} and can no longer be edited");

        var tournament = await RequireTournamentAsync(Guid.Parse(tournamentId));
        if (patch.Players is not null) AssertSeats(patch.Players, tournament.FormatValue);
        if (patch.RoundConfigs is not null) AssertRoundConfigKeys(tournament, patch.RoundConfigs);

        var tracked = await db.Matches.FirstAsync(m => m.Id == Guid.Parse(matchId));
        if (patch.StageId is not null) tracked.StageId = patch.StageId;
        if (patch.Label is not null) tracked.Label = patch.Label;
        // A patch carrying `scheduledAt: null` clears the clock (BACKLOG #24). The `Has` flag, not
        // the value, decides whether the patch owns the field.
        if (patch.HasScheduledAt)
            tracked.ScheduledAt = patch.ScheduledAt is { } scheduledAt
                ? DateTime.Parse(scheduledAt, null,
                    System.Globalization.DateTimeStyles.AdjustToUniversal
                    | System.Globalization.DateTimeStyles.AssumeUniversal)
                : null;
        if (patch.HasPlayers && patch.Players is not null)
            tracked.Players = JsonDefaults.Serialize(patch.Players);
        if (patch.HasRoundConfigs && patch.RoundConfigs is not null)
            tracked.RoundConfigs = JsonDefaults.Serialize(patch.RoundConfigs);
        if (patch.HasDiscord)
        {
            // Replace the operator-settable channels; keep the ids the bot owns so saving
            // the form never orphans an announcement or live-board message.
            var current = tracked.Discord is { } raw
                ? JsonDefaults.Deserialize<MatchDiscord>(raw) ?? new MatchDiscord()
                : new MatchDiscord();
            tracked.Discord = JsonDefaults.Serialize(new MatchDiscord
            {
                AnnouncementChannelId = patch.Discord?.AnnouncementChannelId,
                LobbyChannelId = patch.Discord?.LobbyChannelId,
                BoothChannelId = patch.Discord?.BoothChannelId,
                AnnouncementMessageId = current.AnnouncementMessageId,
                LiveBoardMessageId = current.LiveBoardMessageId
            });
        }
        tracked.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        return tracked;
    }

    /// <summary>Vietnam is UTC+7 all year — no DST, so a fixed offset is exact, not a guess.</summary>
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    public sealed record MatchAnnouncement(
        string ChannelId, string MessageId, string Content, DateTime? ScheduledAt);

    /// <summary>
    /// Q1: the operator presses "Gửi thông báo" and the bot posts one message. The text is a
    /// pure function of the row so the preview and the send can never differ.
    /// </summary>
    public static string AnnouncementContent(MatchEntity match)
    {
        var lines = new List<string> { $"AOC — {match.Label}" };
        if (match.ScheduledAt is { } scheduled)
        {
            var local = scheduled.ToUniversalTime().Add(VietnamOffset);
            lines.Add($"Bắt đầu: {local:HH:mm dd/MM} (giờ VN)");
        }
        return string.Join("\n", lines);
    }

    /// <summary>
    /// Post the announcement and remember the message id (keeping the channel and the ids the
    /// bot owns). Awaited, unlike the voice hooks: the operator is waiting on this one, and a
    /// failure has to reach them instead of turning into a silent success.
    /// </summary>
    public async Task<MatchAnnouncement> AnnounceAsync(MatchEntity match,
        Discord.IDiscordVoice voice, CancellationToken cancellationToken)
    {
        var discord = match.Discord is { } raw
            ? JsonDefaults.Deserialize<MatchDiscord>(raw) ?? new MatchDiscord()
            : new MatchDiscord();

        var channelId = discord.AnnouncementChannelId;
        if (string.IsNullOrWhiteSpace(channelId))
            throw new MatchError(MatchErrorCode.VALIDATION,
                "Trận này chưa có kênh thông báo — điền \"Kênh thông báo\" rồi lưu cấu hình trước.");
        if (!voice.Enabled)
            throw new MatchError(MatchErrorCode.VALIDATION,
                "Chưa cấu hình Discord bot (DISCORD_BOT_TOKEN).");

        var content = AnnouncementContent(match);
        string? messageId;
        try
        {
            messageId = await voice.SendMessageAsync(channelId, content, cancellationToken);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            throw new MatchError(MatchErrorCode.VALIDATION,
                $"Discord không nhận tin nhắn: {error.Message}");
        }
        if (string.IsNullOrEmpty(messageId))
            throw new MatchError(MatchErrorCode.VALIDATION,
                "Discord không trả về id tin nhắn — kiểm tra quyền của bot rồi thử lại.");

        var tracked = await db.Matches.FirstAsync(m => m.Id == match.Id, cancellationToken);
        tracked.Discord = JsonDefaults.Serialize(new MatchDiscord
        {
            AnnouncementChannelId = channelId,
            AnnouncementMessageId = messageId,
            LiveBoardMessageId = discord.LiveBoardMessageId,
            LobbyChannelId = discord.LobbyChannelId,
            BoothChannelId = discord.BoothChannelId
        });
        tracked.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellationToken);

        return new MatchAnnouncement(channelId, messageId, content, match.ScheduledAt);
    }

    public async Task<MatchEntity> EjectSeatAsync(string tournamentId, string matchId, string userId)
    {
        var mid = Guid.Parse(matchId);
        var uid = Guid.Parse(userId);

        var match = await db.Matches.FirstOrDefaultAsync(m =>
            m.Id == mid && m.TournamentId == Guid.Parse(tournamentId));
        if (match is null)
            throw new MatchError(MatchErrorCode.NOT_FOUND, $"match {matchId} not found");

        // A seat can be taken back at any point: a contestant who typed the wrong code
        // must not stay in the match because the clock already started. The seats are
        // the list the match plays from, not the record of what happened — answers,
        // stats and results keep the user id either way.
        var seats = match.PlayersList;
        if (!MatchSeats.IsSeatedInMatch(seats, uid))
            throw new MatchError(MatchErrorCode.NOT_FOUND, $"no seat for {userId} in match {matchId}");

        var next = seats
            .Where(s => !(s.Kind == "user" && Guid.TryParse(s.UserId, out var id) && id == uid))
            .ToList();
        match.Players = JsonDefaults.Serialize(next);
        match.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        return match;
    }

    /// <summary>
    /// Erases a match in any state — running, finished or not yet started. The desk asks for
    /// it, and every row that describes the match cascades with it (0040, 0042); refusing
    /// because the clock happens to be running only leaves a broken match in the way. What
    /// the caller gets back is the row as it was, so the audit can say which state it erased.
    /// </summary>
    public async Task<MatchEntity> DeleteMatchAsync(string tournamentId, string matchId)
    {
        var existing = await GetMatchAsync(tournamentId, matchId);

        var tracked = await db.Matches.FirstAsync(m => m.Id == Guid.Parse(matchId));
        db.Matches.Remove(tracked);
        await db.SaveChangesAsync();
        return tracked;
    }
}
