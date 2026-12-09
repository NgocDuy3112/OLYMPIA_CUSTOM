using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Matches;
using AOC.Api.Modules.Roster;
using AOC.Api.Modules.Standings;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class ContestantVoidTests
{
    private sealed record Seeded(
        Guid TournamentId,
        Guid MatchId,
        Guid[] PlayerIds,
        string[] Names);

    private static async Task<Seeded> SeedAsync(AOCDbContext db)
    {
        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var playerIds = new[] { Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid() };
        var names = new[] { "An", "Bình", "Cúc" };

        db.Users.Add(new UserEntity
        {
            Id = ownerId,
            Role = UserRole.ADMIN,
            Username = $"void-owner-{Guid.NewGuid():N}"[..22],
            DisplayName = "Owner",
            CreatedAt = now,
            UpdatedAt = now
        });
        for (var index = 0; index < playerIds.Length; index += 1)
        {
            db.Users.Add(new UserEntity
            {
                Id = playerIds[index],
                Role = UserRole.PLAYER,
                Username = $"void-{Guid.NewGuid():N}"[..22],
                DisplayName = names[index],
                CreatedAt = now,
                UpdatedAt = now
            });
        }
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Void cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new TournamentFormat { CompetitorsPerMatch = 3 }),
            Stages = JsonDefaults.Serialize(new[] { new Stage { Id = "s1", Title = "Chung kết" } }),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        foreach (var playerId in playerIds)
        {
            db.TournamentPlayers.Add(new TournamentPlayerEntity
            {
                TournamentId = tournamentId,
                UserId = playerId,
                EnrolledAt = now
            });
        }
        await db.SaveChangesAsync();

        var matchId = Guid.NewGuid();
        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Chung kết",
            Status = MatchStatus.FINISHED,
            Players = JsonDefaults.Serialize(playerIds
                .Select((id, index) => new Seat { Kind = "user", UserId = id.ToString(), Seed = index + 1 })
                .ToList()),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(Array.Empty<MatchQuestion>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.MatchResults.Add(new MatchResultEntity
        {
            MatchId = matchId,
            TournamentId = tournamentId,
            Results = JsonDefaults.Serialize(new List<ResultEntry>
            {
                new() { Kind = "user", UserId = playerIds[0].ToString(), TotalScore = 100, Rank = 1, RoundScores = [] },
                new() { Kind = "user", UserId = playerIds[1].ToString(), TotalScore = 90, Rank = 2, RoundScores = [] },
                new() { Kind = "user", UserId = playerIds[2].ToString(), TotalScore = 80, Rank = 3, RoundScores = [] }
            }),
            ComputedAt = now
        });
        await db.SaveChangesAsync();

        return new Seeded(tournamentId, matchId, playerIds, names);
    }

    private static RosterService RosterOf(AOCDbContext db)
        => new(db, new ContestantVoidService(db, new StandingsService(db)));

    private static async Task<List<ResultEntry>> ResultsOf(AOCDbContext db, Guid matchId)
    {
        var row = await db.MatchResults.AsNoTracking().FirstAsync(r => r.MatchId == matchId);
        return JsonDefaults.Deserialize<List<ResultEntry>>(row.Results) ?? [];
    }

    [DbFact]
    public async Task Removing_a_contestant_takes_their_line_out_and_promotes_the_rest()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        var report = await RosterOf(db).RemoveContestantAsync(
            seeded.TournamentId.ToString(), seeded.PlayerIds[1].ToString());

        Assert.Single(report.MatchIds);
        db.ChangeTracker.Clear();

        var results = await ResultsOf(db, seeded.MatchId);
        Assert.Equal(2, results.Count);
        Assert.DoesNotContain(results, row => row.UserId == seeded.PlayerIds[1].ToString());
        Assert.Equal(1, results.Single(row => row.UserId == seeded.PlayerIds[0].ToString()).Rank);
        Assert.Equal(2, results.Single(row => row.UserId == seeded.PlayerIds[2].ToString()).Rank);
        Assert.Equal(80, results.Single(row => row.UserId == seeded.PlayerIds[2].ToString()).TotalScore);
    }

    [DbFact]
    public async Task The_standings_follow_the_promotion()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        await RosterOf(db).RemoveContestantAsync(
            seeded.TournamentId.ToString(), seeded.PlayerIds[1].ToString());

        var standings = await new StandingsService(db).GetStandingsAsync(seeded.TournamentId.ToString());
        var byId = standings.ToDictionary(row => row.UserId);

        Assert.False(byId.ContainsKey(seeded.PlayerIds[1].ToString()));
        Assert.Equal(1, byId[seeded.PlayerIds[0].ToString()].Place);
        Assert.Equal(2, byId[seeded.PlayerIds[2].ToString()].Place);
    }

    [DbFact]
    public async Task A_scored_match_never_ranks_a_contestant_who_left()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        await RosterOf(db).RemoveContestantAsync(
            seeded.TournamentId.ToString(), seeded.PlayerIds[1].ToString());

        db.ChangeTracker.Clear();
        var match = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == seeded.MatchId);
        await new MatchScoringService(db).ScoreMatchAsync(seeded.MatchId, match);

        var results = await ResultsOf(db, seeded.MatchId);
        Assert.DoesNotContain(results, row => row.UserId == seeded.PlayerIds[1].ToString());
        Assert.Equal(1, results.Single(row => row.UserId == seeded.PlayerIds[0].ToString()).Rank);
        Assert.Equal(2, results.Single(row => row.UserId == seeded.PlayerIds[2].ToString()).Rank);
    }

    [DbFact]
    public async Task Erasing_an_account_voids_their_lines_everywhere()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        var erased = await RosterOf(db).DeletePlayerAsync(seeded.PlayerIds[1].ToString());

        Assert.Equal(seeded.PlayerIds[1].ToString(), erased.Item1);
        Assert.Single(erased.Item3.MatchIds);
        db.ChangeTracker.Clear();

        var results = await ResultsOf(db, seeded.MatchId);
        Assert.Equal(2, results.Count);
        Assert.DoesNotContain(results, row => row.UserId == seeded.PlayerIds[1].ToString());
    }

    [DbFact]
    public async Task Taking_a_seat_out_of_a_match_voids_only_that_match()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        var match = await db.Matches.FirstAsync(m => m.Id == seeded.MatchId);
        match.Status = MatchStatus.UPCOMING;
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        var kept = seeded.PlayerIds.Where(id => id != seeded.PlayerIds[2]).ToList();
        var service = new MatchesService(db, new MatchAssemblyService(db), new ContestantVoidService(db, new StandingsService(db)));
        await service.UpdateMatchAsync(
            seeded.TournamentId.ToString(),
            seeded.MatchId.ToString(),
            new AOC.Api.Modules.Matches.MatchSchemas.UpdateMatchInput(
                StageId: null,
                Label: null,
                ScheduledAt: null,
                Players: kept
                    .Select((id, index) => new Seat { Kind = "user", UserId = id.ToString(), Seed = index + 1 })
                    .ToList(),
                RoundConfigs: null,
                Discord: null,
                HasStageId: false,
                HasLabel: false,
                HasScheduledAt: false,
                HasPlayers: true,
                HasRoundConfigs: false,
                HasDiscord: false));

        db.ChangeTracker.Clear();
        var results = await ResultsOf(db, seeded.MatchId);
        Assert.Equal(2, results.Count);
        Assert.DoesNotContain(results, row => row.UserId == seeded.PlayerIds[2].ToString());
    }
}
