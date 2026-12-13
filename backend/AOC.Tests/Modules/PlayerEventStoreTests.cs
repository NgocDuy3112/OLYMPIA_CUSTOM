using System.Text.Json;
using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AOC.Tests.Modules;

public class PlayerEventStoreTests
{
    private sealed record Seeded(Guid MatchId, Guid PlayerId);

    private static async Task<Seeded> SeedAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();

        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var playerId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var matchId = Guid.NewGuid();

        db.Users.Add(new UserEntity
        {
            Id = ownerId,
            Role = UserRole.ADMIN,
            Username = $"telem-{Guid.NewGuid():N}"[..20],
            DisplayName = "Owner",
            CreatedAt = now,
            UpdatedAt = now
        });
        db.Users.Add(new UserEntity
        {
            Id = playerId,
            Role = UserRole.PLAYER,
            Username = $"telem-{Guid.NewGuid():N}"[..20],
            Email = $"{Guid.NewGuid():N}@example.test",
            DisplayName = "An",
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Telemetry cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new TournamentFormat { CompetitorsPerMatch = 2 }),
            Stages = JsonDefaults.Serialize(Array.Empty<Stage>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Trận 01",
            Status = MatchStatus.LIVE,
            Kind = MatchKind.STANDARD,
            Players = JsonDefaults.Serialize(new[]
            {
                new { kind = "user", userId = playerId.ToString(), seed = 1 },
                new { kind = "user", userId = ownerId.ToString(), seed = 2 }
            }),
            RoundConfigs = JsonDefaults.EmptyObject,
            Questions = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();
        return new Seeded(matchId, playerId);
    }

    private static JsonElement Payload(string text)
        => JsonSerializer.SerializeToElement(new { text }, JsonApiOptions);

    private static readonly JsonSerializerOptions JsonApiOptions = new(JsonSerializerDefaults.Web);

    [DbFact]
    public async Task A_batch_lands_in_order_with_unknown_kinds_dropped()
    {
        var seeded = await SeedAsync();
        var questionId = Guid.NewGuid();

        using var db = AuthTestDb.OpenDb();
        var store = new PlayerEventStore(db);
        var written = await store.AppendAsync(seeded.MatchId, seeded.PlayerId,
        [
            new PlayerEventIn("focus", null, "giai-ma", null, null),
            new PlayerEventIn("draft", questionId, "giai-ma", Payload("con ng"), null),
            new PlayerEventIn("draft", questionId, "giai-ma", Payload("con người"), null),
            new PlayerEventIn("hover", null, null, null, null)
        ]);

        Assert.Equal(3, written);

        var rows = await store.ReadAsync(seeded.MatchId, seeded.PlayerId, null, 50);
        Assert.Equal(["focus", "draft", "draft"], rows.Select(row => row.Kind));
        Assert.Equal(questionId, rows[1].QuestionId);
        Assert.Contains("người", rows[2].Payload!.Value.GetRawText());

        var filtered = await store.ReadAsync(seeded.MatchId, seeded.PlayerId, questionId, 50);
        Assert.Equal(2, filtered.Count);
    }

    [DbFact]
    public async Task An_oversized_payload_is_truncated_instead_of_rejected()
    {
        var seeded = await SeedAsync();
        var big = new string('x', PlayerEventStore.MaxPayloadChars * 2);

        using var db = AuthTestDb.OpenDb();
        var store = new PlayerEventStore(db);
        await store.AppendAsync(seeded.MatchId, seeded.PlayerId,
            [new PlayerEventIn("draft", null, "but-pha", Payload(big), null)]);

        var rows = await store.ReadAsync(seeded.MatchId, seeded.PlayerId, null, 10);
        var payload = rows.Single().Payload!.Value;
        Assert.True(payload.GetProperty("truncated").GetBoolean());
        Assert.True(payload.GetProperty("text").GetString()!.Length <= PlayerEventStore.MaxPayloadChars);
    }

    [DbFact]
    public async Task Rows_older_than_the_cutoff_are_pruned()
    {
        var seeded = await SeedAsync();

        using var db = AuthTestDb.OpenDb();
        var store = new PlayerEventStore(db);
        await store.AppendAsync(seeded.MatchId, seeded.PlayerId,
            [new PlayerEventIn("focus", null, null, null, null)]);

        await store.DeleteOlderThanAsync(DateTime.UtcNow.AddMinutes(-1), 100, default);
        Assert.Single(await store.ReadAsync(seeded.MatchId, seeded.PlayerId, null, 10));

        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE match_player_events SET at = now() - interval '30 days' WHERE match_id = {seeded.MatchId}");

        var old = await store.DeleteOlderThanAsync(DateTime.UtcNow.AddDays(-1), 100, default);
        Assert.True(old >= 1);
        Assert.Empty(await store.ReadAsync(seeded.MatchId, seeded.PlayerId, null, 10));
    }
}
