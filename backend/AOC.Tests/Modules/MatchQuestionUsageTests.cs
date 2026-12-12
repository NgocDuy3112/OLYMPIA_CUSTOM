using AOC.Api.Modules.Matches;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// The read is raw SQL over a table the recorder writes: the column aliases have to be the
/// names the context expects, which is snake_case, otherwise the endpoint fails at runtime
/// while every unit test still passes.
/// </summary>
public class MatchQuestionUsageTests
{
    [DbFact]
    public async Task A_played_question_reads_back_with_its_round_and_time()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var matchId = Guid.NewGuid();
        var ownerId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var questionId = Guid.NewGuid();
        var sourceId = Guid.NewGuid();

        using var seed = AuthTestDb.OpenDb();
        var now = DateTime.UtcNow;
        seed.Users.Add(new UserEntity
        {
            Id = ownerId,
            Role = UserRole.ADMIN,
            Username = $"usage-{Guid.NewGuid():N}"[..20],
            DisplayName = "Owner",
            CreatedAt = now,
            UpdatedAt = now
        });
        await seed.SaveChangesAsync();

        seed.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Usage cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new TournamentFormat { CompetitorsPerMatch = 2 }),
            Stages = JsonDefaults.Serialize(Array.Empty<Stage>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await seed.SaveChangesAsync();
        seed.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Trận 01",
            Status = MatchStatus.FINISHED,
            Kind = MatchKind.STANDARD,
            Players = JsonDefaults.Serialize(Array.Empty<object>()),
            RoundConfigs = JsonDefaults.EmptyObject,
            Questions = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await seed.SaveChangesAsync();
        await seed.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO match_question_usage (match_id, question_id, round_id, source_id, opened_at, source)
            VALUES ({matchId}, {questionId}, {"giai-ma"}, {sourceId}, now(), 'live')
            """);

        var rows = await new MatchQuestionUsageService(AuthTestDb.OpenDb()).RowsAsync(matchId);

        var row = Assert.Single(rows);
        Assert.Equal(questionId, row.QuestionId);
        Assert.Equal(sourceId, row.SourceId);
        Assert.Equal("giai-ma", row.RoundId);
        Assert.Equal("live", row.Source);
        Assert.True(row.OpenedAt > now.AddMinutes(-1));

        using var cleanup = AuthTestDb.OpenDb();
        await cleanup.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM match_question_usage WHERE match_id = {matchId}");
        await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM matches WHERE id = {matchId}");
        await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM tournaments WHERE id = {tournamentId}");
        await cleanup.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM users WHERE id = {ownerId}");
    }
}
