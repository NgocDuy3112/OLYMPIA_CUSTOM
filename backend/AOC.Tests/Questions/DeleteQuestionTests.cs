using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Questions;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Questions;

public class DeleteQuestionTests
{
    private static async Task<Guid> SeedUserAsync(AOCDbContext db)
    {
        var user = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.ADMIN,
            Username = $"del-{Guid.NewGuid():N}"[..20],
            DisplayName = "Delete Actor",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user.Id;
    }

    private static async Task<QuestionBankEntity> SeedQuestionAsync(
        AOCDbContext db, Guid actorId, QuestionKind kind, string text, Guid? keywordId = null)
    {
        var row = new QuestionBankEntity
        {
            Id = Guid.NewGuid(),
            Kind = kind,
            QuestionText = text,
            KeywordId = keywordId,
            Payload = JsonSerializer.SerializeToElement(new { }),
            Status = QuestionStatus.PUBLISHED,
            Tags = ["giai-ma"],
            CreatedBy = actorId,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        db.QuestionBank.Add(row);
        await db.SaveChangesAsync();
        return row;
    }

    [DbFact]
    public async Task Delete_removes_the_row_instead_of_parking_it()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var actorId = await SeedUserAsync(db);
        var question = await SeedQuestionAsync(db, actorId, QuestionKind.TEXT, "xoá hẳn câu này");

        var service = new QuestionsService(db);
        await service.DeleteQuestionAsync(question.Id.ToString());

        db.ChangeTracker.Clear();
        Assert.False(await db.QuestionBank.AnyAsync(q => q.Id == question.Id));
    }

    [DbFact]
    public async Task Delete_takes_the_hint_set_of_a_keyword_with_it()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var actorId = await SeedUserAsync(db);
        var keyword = await SeedQuestionAsync(db, actorId, QuestionKind.KEYWORD, "từ khoá");
        var hint = await SeedQuestionAsync(db, actorId, QuestionKind.TEXT, "gợi ý 1", keyword.Id);
        var bystander = await SeedQuestionAsync(db, actorId, QuestionKind.TEXT, "câu khác");

        var service = new QuestionsService(db);
        await service.DeleteQuestionAsync(keyword.Id.ToString());

        db.ChangeTracker.Clear();
        var remaining = await db.QuestionBank.AsNoTracking()
            .Where(q => q.Id == keyword.Id || q.Id == hint.Id || q.Id == bystander.Id)
            .Select(q => q.Id)
            .ToListAsync();
        Assert.Equal([bystander.Id], remaining);
    }

    [DbFact]
    public async Task Delete_unknown_question_is_not_found()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();

        var service = new QuestionsService(db);
        var error = await Assert.ThrowsAsync<QuestionError>(
            () => service.DeleteQuestionAsync(Guid.NewGuid().ToString()));
        Assert.Equal(QuestionErrorCode.NOT_FOUND, error.Code);
    }

    [DbFact]
    public async Task Delete_drops_the_copy_from_an_upcoming_match_and_bumps_its_revision()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var actorId = await SeedUserAsync(db);
        var doomed = await SeedQuestionAsync(db, actorId, QuestionKind.TEXT, "câu sắp bị xoá");
        var keeper = await SeedQuestionAsync(db, actorId, QuestionKind.TEXT, "câu còn lại");

        var now = DateTime.UtcNow;
        var tournamentId = Guid.NewGuid();
        var matchId = Guid.NewGuid();
        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Delete cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            OwnerId = actorId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new { }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        MatchQuestion Copy(QuestionBankEntity source, int position) => new()
        {
            Id = Guid.NewGuid().ToString(),
            RoundId = "khoi-dong",
            TurnId = "phase1",
            Position = position,
            Mode = QuestionMode.text,
            Kind = QuestionKind.TEXT,
            QuestionText = source.QuestionText,
            Points = 10,
            Payload = new QuestionPayload.Text(["đáp án"]),
            SourceId = source.Id.ToString()
        };

        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Vòng 1",
            Status = MatchStatus.UPCOMING,
            Players = JsonDefaults.Serialize(Array.Empty<Seat>()),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(new List<MatchQuestion>
            {
                Copy(doomed, 0),
                Copy(keeper, 1)
            }),
            AssemblyRevision = 3,
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var service = new QuestionsService(db);
        await service.DeleteQuestionAsync(doomed.Id.ToString());

        db.ChangeTracker.Clear();
        var match = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == matchId);
        var question = Assert.Single(match.QuestionsList);
        Assert.Equal(keeper.Id.ToString(), question.SourceId);
        Assert.Equal(4, match.AssemblyRevision);
    }
}
