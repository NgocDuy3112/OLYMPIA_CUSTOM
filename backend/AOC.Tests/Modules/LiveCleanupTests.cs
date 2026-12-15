using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Modules.Live;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class LiveCleanupTests
{
    private static LiveCleanupService ServiceFor(AOCDbContext db)
    {
        var services = new ServiceCollection();
        services.AddSingleton(db);
        var provider = services.BuildServiceProvider();
        return new LiveCleanupService(
            provider.GetRequiredService<IServiceScopeFactory>(),
            LiveCleanupOptions.Default,
            NullLogger<LiveCleanupService>.Instance);
    }

    private sealed record Seeded(Guid OwnerId, Guid TournamentId, Guid FinishedOldId, Guid FinishedFreshId, Guid LiveId);

    private static MatchLiveEntity LiveRow(Guid matchId, DateTime updatedAt) => new()
    {
        MatchId = matchId,
        Version = 1,
        RoundId = "khoi-dong",
        State = JsonSerializer.SerializeToElement(new { marker = "cleanup" }),
        Archive = JsonSerializer.SerializeToElement(new { }),
        UpdatedAt = updatedAt
    };

    private static async Task<Seeded> SeedAsync(AOCDbContext db)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var finishedOldId = Guid.NewGuid();
        var finishedFreshId = Guid.NewGuid();
        var liveId = Guid.NewGuid();

        db.Users.Add(new UserEntity
        {
            Id = ownerId,
            Role = UserRole.ADMIN,
            Username = $"cleanup-{Guid.NewGuid():N}"[..20],
            DisplayName = "Owner",
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Cleanup cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonSerializer.SerializeToElement(Array.Empty<object>()),
            Format = JsonSerializer.SerializeToElement(new { }),
            Stages = JsonSerializer.SerializeToElement(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        MatchEntity Match(Guid id, MatchStatus status, DateTime updatedAt) => new()
        {
            Id = id,
            TournamentId = tournamentId,
            StageId = "s1",
            Label = "Trận",
            Status = status,
            Players = JsonSerializer.SerializeToElement(Array.Empty<object>()),
            RoundConfigs = JsonSerializer.SerializeToElement(new { }),
            Questions = JsonSerializer.SerializeToElement(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = updatedAt
        };

        db.Matches.AddRange(
            Match(finishedOldId, MatchStatus.FINISHED, now.AddHours(-3)),
            Match(finishedFreshId, MatchStatus.FINISHED, now),
            Match(liveId, MatchStatus.LIVE, now));
        await db.SaveChangesAsync();

        db.MatchLive.AddRange(
            LiveRow(finishedOldId, now.AddHours(-3)),
            LiveRow(finishedFreshId, now),
            LiveRow(liveId, now.AddHours(-3)));
        await db.SaveChangesAsync();

        return new Seeded(ownerId, tournamentId, finishedOldId, finishedFreshId, liveId);
    }

    private static async Task CleanupAsync(AOCDbContext db, Seeded seeded)
    {
        db.MatchLive.RemoveRange(db.MatchLive.Where(l =>
            l.MatchId == seeded.FinishedOldId || l.MatchId == seeded.FinishedFreshId || l.MatchId == seeded.LiveId));
        await db.SaveChangesAsync();
        db.Matches.RemoveRange(db.Matches.Where(m => m.TournamentId == seeded.TournamentId));
        await db.SaveChangesAsync();
        db.Tournaments.RemoveRange(db.Tournaments.Where(t => t.Id == seeded.TournamentId));
        await db.SaveChangesAsync();
        db.Users.RemoveRange(db.Users.Where(u => u.Id == seeded.OwnerId));
        await db.SaveChangesAsync();
    }

    [DbFact]
    public async Task Sweep_removes_live_rows_of_finished_matches_past_the_grace_window()
    {
        var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);
        try
        {
            var removed = await ServiceFor(db).SweepAsync(CancellationToken.None);

            Assert.True(removed >= 1);
            Assert.False(await db.MatchLive.AnyAsync(l => l.MatchId == seeded.FinishedOldId));
            Assert.True(await db.MatchLive.AnyAsync(l => l.MatchId == seeded.FinishedFreshId));
            Assert.True(await db.MatchLive.AnyAsync(l => l.MatchId == seeded.LiveId));
        }
        finally
        {
            await CleanupAsync(db, seeded);
        }
    }
}
