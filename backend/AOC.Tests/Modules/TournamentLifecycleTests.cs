using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Matches;
using AOC.Api.Modules.Tournaments;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class TournamentLifecycleTests
{
    private sealed record Seeded(Guid TournamentId, Guid OwnerId);

    private static async Task<Seeded> SeedAsync(AOCDbContext db)
    {
        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();

        db.Users.Add(new UserEntity
        {
            Id = ownerId,
            Role = UserRole.ADMIN,
            Username = "lifecycle-" + Guid.NewGuid().ToString("N")[..8],
            DisplayName = "Owner",
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Lifecycle cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Current = true,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new TournamentFormat { CompetitorsPerMatch = 4 }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        return new Seeded(tournamentId, ownerId);
    }

    private static async Task<Guid> AddMatchAsync(AOCDbContext db, Guid tournamentId, MatchStatus status)
    {
        var now = DateTime.UtcNow;
        var matchId = Guid.NewGuid();
        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Vòng 1",
            Status = status,
            Players = JsonDefaults.Serialize(Array.Empty<Seat>()),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(Array.Empty<MatchQuestion>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();
        return matchId;
    }

    [DbFact]
    public async Task Close_refuses_while_a_match_is_LIVE()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);
        await AddMatchAsync(db, seeded.TournamentId, MatchStatus.LIVE);

        var service = new TournamentsService(db);
        var error = await CaptureAsync(() => service.CloseTournamentAsync(seeded.TournamentId.ToString()));

        Assert.Equal(409, error.Status);
        Assert.Equal(TournamentErrorCode.CONFLICT, error.Code);
        Assert.Contains("LIVE", error.Message);

        db.ChangeTracker.Clear();
        var row = await db.Tournaments.AsNoTracking().FirstAsync(t => t.Id == seeded.TournamentId);
        Assert.Null(row.ClosedAt);
        Assert.True(row.Current);
    }

    [DbFact]
    public async Task Close_sets_ClosedAt_and_clears_Current()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);
        await AddMatchAsync(db, seeded.TournamentId, MatchStatus.FINISHED);

        var service = new TournamentsService(db);
        var row = await service.CloseTournamentAsync(seeded.TournamentId.ToString());

        Assert.NotNull(row.ClosedAt);
        Assert.False(row.Current);

        db.ChangeTracker.Clear();
        var stored = await db.Tournaments.AsNoTracking().FirstAsync(t => t.Id == seeded.TournamentId);
        Assert.NotNull(stored.ClosedAt);
        Assert.False(stored.Current);
    }

    [DbFact]
    public async Task Close_rejects_a_tournament_that_is_already_closed()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        var service = new TournamentsService(db);
        await service.CloseTournamentAsync(seeded.TournamentId.ToString());
        var error = await CaptureAsync(() => service.CloseTournamentAsync(seeded.TournamentId.ToString()));

        Assert.Equal(409, error.Status);
        Assert.Equal(TournamentErrorCode.CLOSED, error.Code);
    }

    [DbFact]
    public async Task Delete_refuses_while_matches_exist_and_reports_the_count()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);
        await AddMatchAsync(db, seeded.TournamentId, MatchStatus.UPCOMING);
        await AddMatchAsync(db, seeded.TournamentId, MatchStatus.FINISHED);

        var service = new TournamentsService(db);
        var error = await CaptureAsync(() => service.DeleteTournamentAsync(seeded.TournamentId.ToString()));

        Assert.Equal(409, error.Status);
        Assert.Equal(TournamentErrorCode.CONFLICT, error.Code);
        Assert.Contains("2 match(es)", error.Message);

        db.ChangeTracker.Clear();
        Assert.True(await db.Tournaments.AsNoTracking()
            .AnyAsync(t => t.Id == seeded.TournamentId));
    }

    [DbFact]
    public async Task A_match_can_be_created_empty_and_seated_before_it_starts()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);
        var service = new MatchesService(db, new MatchAssemblyService(db));

        // A stage to put the match in — the seat list is what this test is about.
        var tournament = await db.Tournaments.FirstAsync(t => t.Id == seeded.TournamentId);
        tournament.Stages = JsonDefaults.Serialize(new[]
        {
            new { id = "s1", title = "Vòng 1", matchCount = 1 }
        });
        await db.SaveChangesAsync();

        // No seats, then two: the desk hears who plays after making the match.
        var match = await service.CreateMatchAsync(seeded.TournamentId.ToString(),
            new MatchSchemas.CreateMatchInput(
                Kind: null,
                StageId: "s1",
                Slot: null,
                Label: "Trận trống",
                ScheduledAt: null,
                Players: [],
                RoundConfigs: null,
                Questions: null));
        Assert.Empty(match.PlayersList);

        var filled = await service.UpdateMatchAsync(seeded.TournamentId.ToString(),
            match.Id.ToString(),
            new MatchSchemas.UpdateMatchInput(
                StageId: null, Label: null, ScheduledAt: null,
                Players:
                [
                    new Seat { Kind = "user", UserId = Guid.NewGuid().ToString(), Seed = 1 },
                    new Seat { Kind = "user", UserId = Guid.NewGuid().ToString(), Seed = 2 }
                ],
                RoundConfigs: null, Discord: null,
                HasStageId: false, HasLabel: false, HasScheduledAt: false,
                HasPlayers: true, HasRoundConfigs: false, HasDiscord: false));
        Assert.Equal(2, filled.PlayersList.Count);

        db.Matches.RemoveRange(db.Matches.Where(m => m.Id == match.Id));
        await db.SaveChangesAsync();
    }

    [DbFact]
    public async Task A_match_that_is_on_air_can_be_erased_with_everything_it_carried()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);
        var matchId = await AddMatchAsync(db, seeded.TournamentId, MatchStatus.LIVE);
        var playerId = Guid.NewGuid();
        var questionId = Guid.NewGuid();

        db.MatchLive.Add(new MatchLiveEntity
        {
            MatchId = matchId,
            Version = 3,
            RoundId = "but-pha",
            State = JsonSerializer.SerializeToElement(new { waiting = true }, JsonDefaults.Options),
            Archive = JsonSerializer.SerializeToElement(new { }, JsonDefaults.Options),
            UpdatedAt = DateTime.UtcNow
        });
        db.Users.Add(new UserEntity
        {
            Id = playerId,
            Role = UserRole.PLAYER,
            Username = $"onair-{playerId.ToString("N")[..10]}",
            DisplayName = "On air"
        });
        await db.SaveChangesAsync();
        db.Answers.Add(new AnswerEntity
        {
            MatchId = matchId,
            QuestionId = questionId,
            UserId = playerId,
            Value = JsonSerializer.SerializeToElement(new { text = "x" }, JsonDefaults.Options),
            PointsAwarded = 10
        });
        await db.SaveChangesAsync();

        var erased = await new MatchesService(db, new MatchAssemblyService(db))
            .DeleteMatchAsync(seeded.TournamentId.ToString(), matchId.ToString());

        Assert.Equal(MatchStatus.LIVE, erased.Status);

        db.ChangeTracker.Clear();
        Assert.False(await db.Matches.AsNoTracking().AnyAsync(m => m.Id == matchId));
        Assert.False(await db.MatchLive.AsNoTracking().AnyAsync(l => l.MatchId == matchId));
        Assert.False(await db.Answers.AsNoTracking().AnyAsync(a => a.MatchId == matchId));

        db.Users.RemoveRange(db.Users.Where(u => u.Id == playerId));
        await db.SaveChangesAsync();
    }

    [DbFact]
    public async Task Delete_removes_the_row_once_every_match_is_gone()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);
        var matchId = await AddMatchAsync(db, seeded.TournamentId, MatchStatus.UPCOMING);

        await new MatchesService(db, new MatchAssemblyService(db))
            .DeleteMatchAsync(seeded.TournamentId.ToString(), matchId.ToString());
        await new TournamentsService(db).DeleteTournamentAsync(seeded.TournamentId.ToString());

        db.ChangeTracker.Clear();
        Assert.False(await db.Tournaments.AsNoTracking()
            .AnyAsync(t => t.Id == seeded.TournamentId));
        Assert.False(await db.Matches.AsNoTracking().AnyAsync(m => m.Id == matchId));
    }

    private static async Task<TournamentError> CaptureAsync(Func<Task> action)
    {
        try
        {
            await action();
        }
        catch (TournamentError ex)
        {
            return ex;
        }
        throw new InvalidOperationException("expected a TournamentError");
    }
}
