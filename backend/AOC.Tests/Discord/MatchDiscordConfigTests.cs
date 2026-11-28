using System.Text.Json;
using AOC.Api.Http;
using AOC.Api.Modules.Matches;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using AOC.Tests.Auth;
using AOC.Tests.Modules;
using Xunit;

namespace AOC.Tests.Discord;

/// <summary>
/// The per-match Discord config and the scheduled time: parse → validate → persist →
/// read back through the wire DTO. This is the "combo" half of the config (env holds the
/// bot credentials, the match row holds the channel ids).
/// </summary>
public class MatchDiscordConfigTests
{
    private static JsonElement Body(string json) => JsonDocument.Parse(json).RootElement.Clone();

    private static async Task<(McpToolHarness Harness, Guid MatchId)> UpcomingMatchAsync()
    {
        var harness = McpToolHarness.Open();
        await AuthTestDb.EnsureSchemaAsync();
        var ownerId = await harness.SeedUserAsync(UserRole.ADMIN);
        var tournamentId = await harness.SeedTournamentAsync(ownerId, Visibility.PRIVATE, "but-pha");
        var matchId = await harness.SeedMatchAsync(tournamentId, MatchStatus.UPCOMING);
        return (harness, matchId);
    }

    [Fact]
    public void Valid_channels_and_time_parse()
    {
        var patch = MatchSchemas.ParseUpdate(Body("""
            {
              "scheduledAt": "2026-12-01T12:30:00.000Z",
              "discord": {
                "announcementChannelId": "123456789012345678",
                "lobbyChannelId": null,
                "boothChannelId": "987654321098765432"
              }
            }
            """));

        Assert.True(patch.HasDiscord);
        Assert.Equal("123456789012345678", patch.Discord!.AnnouncementChannelId);
        Assert.Null(patch.Discord.LobbyChannelId);
        Assert.Equal("987654321098765432", patch.Discord.BoothChannelId);
        Assert.Equal("2026-12-01T12:30:00.000Z", patch.ScheduledAt);
    }

    [Fact]
    public void A_non_snowflake_channel_is_refused()
    {
        var error = Assert.Throws<ApiException>(() => MatchSchemas.ParseUpdate(Body("""
            { "discord": { "announcementChannelId": "abc" } }
            """)));

        Assert.Equal(400, error.Status);
        Assert.Contains("Expected a Discord snowflake", error.Message);
    }

    [Fact]
    public void An_unknown_discord_key_is_refused()
    {
        var error = Assert.Throws<ApiException>(() => MatchSchemas.ParseUpdate(Body("""
            { "discord": { "nope": "1" } }
            """)));

        Assert.Contains("/discord/nope: Unknown key", error.Message);
    }

    [Fact]
    public void A_non_iso_scheduled_time_is_refused()
    {
        var error = Assert.Throws<ApiException>(() =>
            MatchSchemas.ParseUpdate(Body("""{ "scheduledAt": "tomorrow 8pm" }""")));

        Assert.Contains("/scheduledAt: Expected string with format 'date-time'", error.Message);
    }

    [DbFact]
    public async Task Saving_the_channels_keeps_the_bot_owned_message_ids()
    {
        var (harness, matchId) = await UpcomingMatchAsync();
        using var _ = harness;

        var row = await harness.Db.Matches.FirstAsync(m => m.Id == matchId);
        row.Discord = JsonDefaults.Serialize(new MatchDiscord
        {
            AnnouncementChannelId = "111111111111111111",
            AnnouncementMessageId = "555555555555555555",
            LiveBoardMessageId = "666666666666666666"
        });
        await harness.Db.SaveChangesAsync();

        var service = new MatchesService(harness.Db, new MatchAssemblyService(harness.Db));
        var patch = MatchSchemas.ParseUpdate(Body("""
            { "discord": { "announcementChannelId": "222222222222222222", "boothChannelId": "333333333333333333" } }
            """));
        await service.UpdateMatchAsync(
            row.TournamentId.ToString(), matchId.ToString(), patch);

        harness.Db.ChangeTracker.Clear();
        var saved = await harness.Db.Matches.AsNoTracking().FirstAsync(m => m.Id == matchId);
        var discord = JsonDefaults.Deserialize<MatchDiscord>(saved.Discord!.Value)!;

        Assert.Equal("222222222222222222", discord.AnnouncementChannelId);
        Assert.Null(discord.LobbyChannelId);
        Assert.Equal("333333333333333333", discord.BoothChannelId);
        Assert.Equal("555555555555555555", discord.AnnouncementMessageId);
        Assert.Equal("666666666666666666", discord.LiveBoardMessageId);
    }

    // ---- Q2: the time is optional at create, and the config survives a LIVE match ----

    [Fact]
    public void Create_parses_without_a_scheduled_time()
    {
        var input = MatchSchemas.ParseCreate(Body("""
            { "stageId": "phase-1", "label": "Trận 1" }
            """));

        Assert.Null(input.ScheduledAt);
    }

    [Fact]
    public void Create_still_validates_a_scheduled_time_it_is_given()
    {
        var error = Assert.Throws<ApiException>(() => MatchSchemas.ParseCreate(Body("""
            { "stageId": "phase-1", "label": "Trận 1", "scheduledAt": "tomorrow 8pm" }
            """)));

        Assert.Contains("/scheduledAt: Expected string with format 'date-time'", error.Message);
    }

    [Fact]
    public void Create_treats_an_explicit_null_as_no_time()
    {
        var input = MatchSchemas.ParseCreate(Body("""
            { "stageId": "phase-1", "label": "Trận 1", "scheduledAt": null }
            """));

        Assert.Null(input.ScheduledAt);
    }

    // ---- BACKLOG #24: PATCH `scheduledAt: null` clears the schedule ----

    [Fact]
    public void Update_accepts_an_explicit_null_as_a_clear()
    {
        var patch = MatchSchemas.ParseUpdate(Body("""{ "scheduledAt": null }"""));

        Assert.True(patch.HasScheduledAt);
        Assert.Null(patch.ScheduledAt);
    }

    [Fact]
    public void Update_does_not_own_the_clock_when_the_key_is_absent()
    {
        var patch = MatchSchemas.ParseUpdate(Body("""{ "label": "Tên mới" }"""));

        Assert.False(patch.HasScheduledAt);
    }

    [Fact]
    public void Update_still_validates_a_time_it_is_given()
    {
        var error = Assert.Throws<ApiException>(() => MatchSchemas.ParseUpdate(Body("""
            { "scheduledAt": "" }
            """)));

        Assert.Contains("/scheduledAt", error.Message);
    }

    [DbFact]
    public async Task An_upcoming_match_can_drop_its_clock()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.UPCOMING);
        using var _ = harness;

        var scheduled = MatchSchemas.ParseUpdate(Body("""{ "scheduledAt": "2026-12-01T12:30:00.000Z" }"""));
        var withClock = await service.UpdateMatchAsync(tournamentId, matchId.ToString(), scheduled);
        Assert.NotNull(withClock.ScheduledAt);

        var cleared = MatchSchemas.ParseUpdate(Body("""{ "scheduledAt": null }"""));
        var row = await service.UpdateMatchAsync(tournamentId, matchId.ToString(), cleared);

        Assert.Null(row.ScheduledAt);
        harness.Db.ChangeTracker.Clear();
        var stored = await harness.Db.Matches.AsNoTracking().FirstAsync(m => m.Id == matchId);
        Assert.Null(stored.ScheduledAt);
    }

    [DbFact]
    public async Task A_patch_without_the_clock_leaves_it_alone()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.UPCOMING);
        using var _ = harness;

        var scheduled = MatchSchemas.ParseUpdate(Body("""{ "scheduledAt": "2026-12-01T12:30:00.000Z" }"""));
        await service.UpdateMatchAsync(tournamentId, matchId.ToString(), scheduled);

        var channelsOnly = MatchSchemas.ParseUpdate(Body("""
            { "discord": { "lobbyChannelId": "444444444444444444" } }
            """));
        var row = await service.UpdateMatchAsync(tournamentId, matchId.ToString(), channelsOnly);

        Assert.Equal(new DateTime(2026, 12, 1, 12, 30, 0, DateTimeKind.Utc), row.ScheduledAt);
    }

    private static async Task<(McpToolHarness Harness, Guid MatchId, string TournamentId, MatchesService Service)>
        MatchWithStatusAsync(MatchStatus status)
    {
        var harness = McpToolHarness.Open();
        var ownerId = await harness.SeedUserAsync(UserRole.ADMIN);
        var tournamentId = await harness.SeedTournamentAsync(ownerId, Visibility.PRIVATE, "but-pha");
        var matchId = await harness.SeedMatchAsync(tournamentId, status);
        var service = new MatchesService(harness.Db, new MatchAssemblyService(harness.Db));
        return (harness, matchId, tournamentId.ToString(), service);
    }

    [DbFact]
    public async Task A_live_match_still_takes_a_new_clock()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.LIVE);
        using var _ = harness;

        var patch = MatchSchemas.ParseUpdate(Body("""{ "scheduledAt": "2026-12-01T12:30:00.000Z" }"""));
        var row = await service.UpdateMatchAsync(tournamentId, matchId.ToString(), patch);

        Assert.Equal(new DateTime(2026, 12, 1, 12, 30, 0, DateTimeKind.Utc), row.ScheduledAt);
    }

    [DbFact]
    public async Task A_live_match_still_takes_new_channels()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.LIVE);
        using var _ = harness;

        var patch = MatchSchemas.ParseUpdate(Body("""
            { "discord": { "announcementChannelId": "111111111111111111" } }
            """));
        var row = await service.UpdateMatchAsync(tournamentId, matchId.ToString(), patch);

        var discord = JsonDefaults.Deserialize<MatchDiscord>(row.Discord!.Value)!;
        Assert.Equal("111111111111111111", discord.AnnouncementChannelId);
    }

    [DbFact]
    public async Task A_live_match_refuses_a_competition_field()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.LIVE);
        using var _ = harness;

        var patch = MatchSchemas.ParseUpdate(Body("""{ "label": "Đổi tên giữa trận" }"""));
        var error = await Assert.ThrowsAsync<MatchError>(() =>
            service.UpdateMatchAsync(tournamentId, matchId.ToString(), patch));

        Assert.Equal(MatchErrorCode.IMMUTABLE, error.Code);
    }

    [DbFact]
    public async Task A_mixed_patch_is_refused_when_any_field_is_immutable()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.LIVE);
        using var _ = harness;

        // A patch carrying `label` AND `scheduledAt` is still a competition edit: the safe
        // answer is "no", not "apply half of it".
        var patch = MatchSchemas.ParseUpdate(Body("""
            { "label": "Đổi tên", "scheduledAt": "2026-12-01T12:30:00.000Z" }
            """));
        var error = await Assert.ThrowsAsync<MatchError>(() =>
            service.UpdateMatchAsync(tournamentId, matchId.ToString(), patch));

        Assert.Equal(MatchErrorCode.IMMUTABLE, error.Code);
    }

    [DbFact]
    public async Task A_finished_match_takes_no_more_config()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.FINISHED);
        using var _ = harness;

        var patch = MatchSchemas.ParseUpdate(Body("""{ "scheduledAt": "2026-12-01T12:30:00.000Z" }"""));
        var error = await Assert.ThrowsAsync<MatchError>(() =>
            service.UpdateMatchAsync(tournamentId, matchId.ToString(), patch));

        Assert.Equal(MatchErrorCode.IMMUTABLE, error.Code);
    }

    [DbFact]
    public async Task An_upcoming_match_takes_the_whole_patch()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.UPCOMING);
        using var _ = harness;

        var patch = MatchSchemas.ParseUpdate(Body("""
            { "label": "Tên mới", "scheduledAt": "2026-12-01T12:30:00.000Z" }
            """));
        var row = await service.UpdateMatchAsync(tournamentId, matchId.ToString(), patch);

        Assert.Equal("Tên mới", row.Label);
        Assert.NotNull(row.ScheduledAt);
    }

    [DbFact]
    public async Task The_match_list_puts_unscheduled_matches_last()
    {
        var (harness, matchId, tournamentId, service) = await MatchWithStatusAsync(MatchStatus.UPCOMING);
        using var _ = harness;

        var later = await harness.Db.Matches.FirstAsync(m => m.Id == matchId);
        later.ScheduledAt = new DateTime(2026, 12, 2, 9, 0, 0, DateTimeKind.Utc);
        harness.Db.Matches.Add(new Infrastructure.Data.Entities.MatchEntity
        {
            Id = Guid.NewGuid(),
            TournamentId = later.TournamentId,
            StageId = later.StageId,
            Label = "chưa xếp giờ",
            ScheduledAt = null,
            Status = MatchStatus.UPCOMING,
            Kind = MatchKind.STANDARD,
            Players = JsonDefaults.Serialize(Array.Empty<Seat>()),
            RoundConfigs = JsonDefaults.EmptyObject,
            Questions = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });
        await harness.Db.SaveChangesAsync();

        var page = await service.ListMatchesAsync(tournamentId, null, Pagination.ParsePage(
            new Dictionary<string, string>()));

        Assert.Equal("chưa xếp giờ", page.Items[^1].Label);
        Assert.All(page.Items[..^1], item => Assert.NotNull(item.ScheduledAt));
    }

    [DbFact]
    public async Task Scheduled_time_and_discord_round_trip_through_the_wire_dto()
    {
        var (harness, matchId) = await UpcomingMatchAsync();
        using var _ = harness;

        var service = new MatchesService(harness.Db, new MatchAssemblyService(harness.Db));
        var patch = MatchSchemas.ParseUpdate(Body("""
            {
              "scheduledAt": "2026-12-01T12:30:00.000Z",
              "discord": { "lobbyChannelId": "444444444444444444" }
            }
            """));
        var row = await service.UpdateMatchAsync(
            (await harness.Db.Matches.AsNoTracking().FirstAsync(m => m.Id == matchId))
                .TournamentId.ToString(),
            matchId.ToString(), patch);

        var detail = MatchDetail.Of(row, []);
        var json = JsonSerializer.SerializeToElement(detail, JsonApi.Options);

        Assert.Equal("2026-12-01T12:30:00Z", json.GetProperty("scheduledAt").GetDateTime().ToString("u").Replace(" ", "T"));
        Assert.Equal("444444444444444444",
            json.GetProperty("discord").GetProperty("lobbyChannelId").GetString());
    }
}
