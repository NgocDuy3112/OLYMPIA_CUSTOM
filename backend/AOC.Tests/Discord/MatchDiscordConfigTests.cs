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
