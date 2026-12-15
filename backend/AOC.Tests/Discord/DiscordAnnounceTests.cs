using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Discord;
using AOC.Api.Modules.Matches;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using AOC.Tests.Modules;
using Xunit;

namespace AOC.Tests.Discord;

/// <summary>
/// Q1 — "Gửi thông báo" is a button the operator presses: the message text is a pure function of
/// the row, and the send is awaited so the id can be remembered (or the reason refused) instead of
/// a fire-and-forget that always says "ok".
/// </summary>
public class DiscordAnnounceTests : IDisposable
{
    private const string ChannelId = "111222333444555666";

    private sealed class FakeVoice : IDiscordVoice
    {
        public bool Enabled { get; init; } = true;
        public string? MessageId { get; init; } = "777888999000111222";
        public Exception? Failure { get; init; }

        public List<(string ChannelId, string Content)> Messages { get; } = [];

        public void PostApply(Guid matchId, string roundId,
            AOC.Api.Modules.Live.LiveRecord<JsonElement> record, AOC.Api.Modules.Live.LiveAction action)
        {
        }

        public void OnBuzz(Guid matchId, string buzzerUserId)
        {
        }

        public void OnMatchEnded(Guid matchId)
        {
        }

        public Task<string?> SendMessageAsync(string channelId, string content,
            CancellationToken cancellationToken)
        {
            if (Failure is not null) return Task.FromException<string?>(Failure);
            Messages.Add((channelId, content));
            return Task.FromResult(MessageId);
        }
    }

    private readonly AOCDbContext db;
    private readonly AOC.Tests.Modules.McpToolHarness harness;

    public DiscordAnnounceTests()
    {
        harness = McpToolHarness.Open();
        db = harness.Db;
    }

    private static MatchEntity Match(string label, DateTime? scheduledAt, MatchDiscord? discord) => new()
    {
        Id = Guid.NewGuid(),
        TournamentId = Guid.NewGuid(),
        StageId = "stage",
        Label = label,
        ScheduledAt = scheduledAt,
        Status = MatchStatus.UPCOMING,
        Kind = MatchKind.STANDARD,
        Players = JsonDefaults.Serialize(Array.Empty<Seat>()),
        RoundConfigs = JsonDefaults.EmptyObject,
        Questions = JsonDefaults.Serialize(Array.Empty<object>()),
        Discord = discord is null ? null : JsonDefaults.Serialize(discord),
        CreatedAt = DateTime.UtcNow,
        UpdatedAt = DateTime.UtcNow
    };

    private static MatchDiscord Config(string? channel = ChannelId, string? messageId = null) => new()
    {
        AnnouncementChannelId = channel,
        AnnouncementMessageId = messageId,
        LiveBoardMessageId = "555666777888999000",
        LobbyChannelId = "222333444555666777"
    };

    [Fact]
    public void The_message_is_the_label_plus_the_time_in_vietnam()
    {
        var match = Match("Vòng 1 — Trận 3",
            new DateTime(2026, 12, 1, 12, 30, 0, DateTimeKind.Utc), Config());

        var content = MatchesService.AnnouncementContent(match);

        Assert.Equal("AOC — Vòng 1 — Trận 3\nBắt đầu: 19:30 01/12 (giờ VN)", content);
    }

    [Fact]
    public void A_match_without_a_time_announces_without_one()
    {
        var match = Match("Vòng 2", null, Config());

        Assert.Equal("AOC — Vòng 2", MatchesService.AnnouncementContent(match));
    }

    [DbFact]
    public async Task Announcing_posts_once_and_remembers_the_message_id()
    {
        var tournamentId = await SeedTournamentAsync();
        var match = Match("Vòng 1", new DateTime(2026, 12, 1, 5, 0, 0, DateTimeKind.Utc), Config());
        match.TournamentId = tournamentId;
        db.Matches.Add(match);
        await db.SaveChangesAsync();

        var voice = new FakeVoice();
        var service = new MatchesService(db, new MatchAssemblyService(db));
        var sent = await service.AnnounceAsync(match, voice, CancellationToken.None);

        var message = Assert.Single(voice.Messages);
        Assert.Equal(ChannelId, message.ChannelId);
        Assert.Equal("AOC — Vòng 1\nBắt đầu: 12:00 01/12 (giờ VN)", message.Content);
        Assert.Equal("777888999000111222", sent.MessageId);

        db.ChangeTracker.Clear();
        var stored = JsonDefaults.Deserialize<MatchDiscord>(
            await db.Matches.Where(m => m.Id == match.Id).Select(m => m.Discord!.Value).SingleAsync())!;
        Assert.Equal("777888999000111222", stored.AnnouncementMessageId);
        Assert.Equal(ChannelId, stored.AnnouncementChannelId);
        Assert.Equal("555666777888999000", stored.LiveBoardMessageId);
        Assert.Equal("222333444555666777", stored.LobbyChannelId);
    }

    [DbFact]
    public async Task Announcing_without_a_channel_says_which_field_to_fill()
    {
        var tournamentId = await SeedTournamentAsync();
        var match = Match("Vòng 1", null, Config(channel: null));
        match.TournamentId = tournamentId;
        db.Matches.Add(match);
        await db.SaveChangesAsync();

        var voice = new FakeVoice();
        var service = new MatchesService(db, new MatchAssemblyService(db));

        var error = await Assert.ThrowsAsync<MatchError>(() =>
            service.AnnounceAsync(match, voice, CancellationToken.None));

        Assert.Equal(MatchErrorCode.VALIDATION, error.Code);
        Assert.Contains("kênh thông báo", error.Message);
        Assert.Empty(voice.Messages);
    }

    [DbFact]
    public async Task Announcing_without_a_bot_refuses_instead_of_pretending()
    {
        var tournamentId = await SeedTournamentAsync();
        var match = Match("Vòng 1", null, Config());
        match.TournamentId = tournamentId;
        db.Matches.Add(match);
        await db.SaveChangesAsync();

        var service = new MatchesService(db, new MatchAssemblyService(db));

        var error = await Assert.ThrowsAsync<MatchError>(() =>
            service.AnnounceAsync(match, new FakeVoice { Enabled = false }, CancellationToken.None));

        Assert.Contains("Chưa cấu hình Discord bot", error.Message);
    }

    [DbFact]
    public async Task A_discord_failure_keeps_the_message_id_untouched_and_tells_the_operator()
    {
        var tournamentId = await SeedTournamentAsync();
        var match = Match("Vòng 1", null, Config(messageId: "existing-message"));
        match.TournamentId = tournamentId;
        db.Matches.Add(match);
        await db.SaveChangesAsync();

        var service = new MatchesService(db, new MatchAssemblyService(db));
        var voice = new FakeVoice { Failure = new HttpRequestException("403 Missing Access") };

        var error = await Assert.ThrowsAsync<MatchError>(() =>
            service.AnnounceAsync(match, voice, CancellationToken.None));
        Assert.Contains("Discord không nhận tin nhắn", error.Message);

        db.ChangeTracker.Clear();
        var stored = JsonDefaults.Deserialize<MatchDiscord>(
            await db.Matches.Where(m => m.Id == match.Id).Select(m => m.Discord!.Value).SingleAsync())!;
        Assert.Equal("existing-message", stored.AnnouncementMessageId);
    }

    private async Task<Guid> SeedTournamentAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var ownerId = await harness.SeedUserAsync(UserRole.ADMIN);
        return await harness.SeedTournamentAsync(ownerId, Visibility.PRIVATE, "but-pha");
    }

    public void Dispose() => db.Dispose();
}
