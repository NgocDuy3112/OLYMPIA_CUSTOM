using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Matches;
using AOC.Api.Modules.Roster;
using AOC.Api.Modules.Tournaments;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// Taking a contestant out of the roster or out of a match is always allowed: the record
/// (answers, stats, results) keeps the user id, so nothing is lost by releasing the seat.
/// Erasing the account is the other action, and it takes that record with it.
/// </summary>
public class RosterRemovalTests
{
    private sealed record Seeded(Guid TournamentId, Guid UserId, Guid UpcomingMatchId, Guid LiveMatchId);

    private static async Task<Seeded> SeedAsync(AOCDbContext db)
    {
        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var userId = Guid.NewGuid();

        db.Users.Add(new UserEntity
        {
            Id = ownerId,
            Role = UserRole.ADMIN,
            Username = $"rm-owner-{Guid.NewGuid():N}"[..20],
            DisplayName = "Owner",
            CreatedAt = now,
            UpdatedAt = now
        });
        db.Users.Add(new UserEntity
        {
            Id = userId,
            Role = UserRole.PLAYER,
            Username = $"rm-{Guid.NewGuid():N}"[..20],
            DisplayName = "An",
            Email = $"{Guid.NewGuid():N}@example.test",
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Removal cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new { }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.TournamentPlayers.Add(new TournamentPlayerEntity
        {
            TournamentId = tournamentId,
            UserId = userId,
            EnrolledAt = now
        });
        await db.SaveChangesAsync();

        Guid Match(MatchStatus status, string label)
        {
            var id = Guid.NewGuid();
            db.Matches.Add(new MatchEntity
            {
                Id = id,
                TournamentId = tournamentId,
                StageId = "s1",
                ScheduledAt = now,
                Label = label,
                Status = status,
                Players = JsonDefaults.Serialize(new List<Seat>
                {
                    new() { Kind = "user", UserId = userId.ToString(), Seed = 1 }
                }),
                RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
                Questions = JsonDefaults.Serialize(Array.Empty<MatchQuestion>()),
                CreatedAt = now,
                UpdatedAt = now
            });
            return id;
        }

        var upcoming = Match(MatchStatus.UPCOMING, "Vòng 1");
        var live = Match(MatchStatus.LIVE, "Vòng 2");
        await db.SaveChangesAsync();

        db.MatchStats.Add(new MatchStatEntity
        {
            MatchId = live,
            TournamentId = tournamentId,
            RoundId = "khoi-dong",
            QuestionId = Guid.NewGuid(),
            UserId = userId,
            Answered = true,
            Correct = true
        });
        await db.SaveChangesAsync();

        return new Seeded(tournamentId, userId, upcoming, live);
    }

    [DbFact]
    public async Task Removing_a_contestant_keeps_the_record_and_releases_upcoming_seats()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        await new RosterService(db).RemoveContestantAsync(
            seeded.TournamentId.ToString(), seeded.UserId.ToString());

        db.ChangeTracker.Clear();
        Assert.False(await db.TournamentPlayers.AsNoTracking()
            .AnyAsync(p => p.TournamentId == seeded.TournamentId && p.UserId == seeded.UserId));

        var upcoming = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == seeded.UpcomingMatchId);
        Assert.Empty(upcoming.PlayersList);

        // A match that already played keeps its snapshot, and the record keeps the player.
        var live = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == seeded.LiveMatchId);
        Assert.Single(live.PlayersList);
        Assert.True(await db.MatchStats.AsNoTracking()
            .AnyAsync(s => s.TournamentId == seeded.TournamentId && s.UserId == seeded.UserId));
    }

    [DbFact]
    public async Task Erasing_a_contestant_deletes_the_account_and_every_row_that_named_it()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        var erased = await new RosterService(db).DeletePlayerAsync(seeded.UserId.ToString());

        db.ChangeTracker.Clear();
        Assert.Equal(seeded.UserId.ToString(), erased.UserId);
        Assert.False(await db.Users.AsNoTracking().AnyAsync(u => u.Id == seeded.UserId));
        Assert.False(await db.TournamentPlayers.AsNoTracking()
            .AnyAsync(p => p.UserId == seeded.UserId));
        Assert.False(await db.MatchStats.AsNoTracking()
            .AnyAsync(s => s.UserId == seeded.UserId));

        // The seat in a match that has not started goes with the account; the match that
        // already played keeps the snapshot of what was played.
        var upcoming = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == seeded.UpcomingMatchId);
        Assert.Empty(upcoming.PlayersList);
        var live = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == seeded.LiveMatchId);
        Assert.Single(live.PlayersList);
    }

    [DbFact]
    public async Task Only_a_contestant_account_can_be_erased()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();

        var now = DateTime.UtcNow;
        var operatorId = Guid.NewGuid();
        db.Users.Add(new UserEntity
        {
            Id = operatorId,
            Role = UserRole.OPERATOR,
            Username = $"erase-op-{Guid.NewGuid():N}"[..20],
            DisplayName = "Operator",
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var refused = await Assert.ThrowsAsync<TournamentError>(
            () => new RosterService(db).DeletePlayerAsync(operatorId.ToString()));
        Assert.Equal(TournamentErrorCode.VALIDATION, refused.Code);
        Assert.True(await db.Users.AsNoTracking().AnyAsync(u => u.Id == operatorId));
    }

    [DbFact]
    public async Task A_seat_can_be_taken_back_from_a_match_that_already_started()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        await new MatchesService(db, new MatchAssemblyService(db)).EjectSeatAsync(
            seeded.TournamentId.ToString(), seeded.LiveMatchId.ToString(), seeded.UserId.ToString());

        db.ChangeTracker.Clear();
        var live = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == seeded.LiveMatchId);
        Assert.Empty(live.PlayersList);
    }
}
