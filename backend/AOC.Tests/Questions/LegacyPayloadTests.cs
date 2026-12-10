using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Matches;
using AOC.Api.Shared;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Questions;

public class LegacyPayloadTests
{
    private const string LegacyChoiceOnly = """{"options":[{"id":"a","text":"Hà Nội"},{"id":"b","text":"Huế"}],"correctSet":["a"]}""";
    private const string LegacyChoiceWithAnswer = """{"acceptedAnswers":["Hà Nội"],"options":[{"id":"a","text":"Hà Nội"}],"correctSet":["a"]}""";
    private const string LegacyBridgeOnly = """{"type":"ORAL"}""";
    private const string LegacyEmpty = """{}""";

    public static TheoryData<string, string[]> LegacyShapes => new()
    {
        { LegacyChoiceOnly, ["Hà Nội"] },
        { LegacyChoiceWithAnswer, ["Hà Nội"] },
        { LegacyBridgeOnly, [] },
        { LegacyEmpty, [] },
    };

    private static async Task<(Guid TournamentId, Guid MatchId, Guid QuestionId)> SeedAsync(
        AOCDbContext db, string payload)
    {
        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var matchId = Guid.NewGuid();
        var questionId = Guid.NewGuid();

        db.Users.Add(new UserEntity
        {
            Id = ownerId,
            Role = UserRole.ADMIN,
            Username = $"legacy-{Guid.NewGuid():N}"[..22],
            DisplayName = "Owner",
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Legacy cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonDefaults.Serialize(AocRulebook.AocRounds),
            Format = JsonDefaults.Serialize(new TournamentFormat { CompetitorsPerMatch = 2 }),
            Stages = JsonDefaults.Serialize(new[] { new Stage { Id = "s1", Title = "Chung kết" } }),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.QuestionBank.Add(new QuestionBankEntity
        {
            Id = questionId,
            Kind = QuestionKind.TEXT,
            QuestionText = "Thủ đô?",
            Payload = JsonSerializer.SerializeToElement(JsonDocument.Parse(payload).RootElement),
            Status = QuestionStatus.PUBLISHED,
            Tags = ["ve-dich:20"],
            CreatedBy = ownerId,
            CreatedAt = now,
            UpdatedAt = now
        });
        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Chung kết",
            Status = MatchStatus.UPCOMING,
            Players = JsonDefaults.Serialize(new List<Seat>()),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>
            {
                ["ve-dich"] = AocRulebook.AocRoundConfig("ve-dich")!
            }),
            Questions = JsonDefaults.Serialize(new List<MatchQuestion>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        return (tournamentId, matchId, questionId);
    }

    [Theory]
    [MemberData(nameof(LegacyShapes))]
    public async Task AssemblyReadsEveryPayloadShapeThatEverExisted(string payload, string[] expected)
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db, payload);

        var tournament = await db.Tournaments.AsNoTracking().FirstAsync(t => t.Id == seeded.TournamentId);
        var roundConfigs = AocRulebook.ResolveRoundRules(
            AocRulebook.AocRounds, new Dictionary<string, RoundConfig>());
        var entries = new List<AssemblyEntry>
        {
            new(RoundId: "ve-dich", TurnId: "phase1", SourceId: seeded.QuestionId.ToString(),
                Position: null, Points: 20)
        };

        var copies = await new MatchAssembly(db).BuildQuestionCopiesAsync(tournament, roundConfigs, entries);

        var question = Assert.Single(copies);
        var read = Assert.IsType<QuestionPayload.Text>(question.Payload);
        Assert.Equal(expected, read.AcceptedAnswers);
    }

    [Fact]
    public async Task AddingAQuestionToAMatchIgnoresTheBridgeKeyOfTheOnesAlreadyThere()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db, LegacyBridgeOnly);

        var entries = new List<AssemblyEntry>
        {
            new(RoundId: "ve-dich", TurnId: "phase1", SourceId: seeded.QuestionId.ToString(),
                Position: null, Points: 20)
        };

        var actor = await db.Tournaments.AsNoTracking()
            .Where(t => t.Id == seeded.TournamentId).Select(t => t.OwnerId).FirstAsync();
        var patch = new AssemblePatchService(db);
        var result = await patch.PatchAssembleAsync(
            seeded.TournamentId.ToString(), seeded.MatchId.ToString(),
            new MatchSchemas.PatchAssembleInput(0, entries), actor);

        Assert.Equal(1, result.AssemblyRevision);
        Assert.Equal(1, result.Added);
    }

    [Theory]
    [MemberData(nameof(LegacyShapes))]
    public void TheBankFaceReadsEveryPayloadShapeThatEverExisted(string payload, string[] expected)
    {
        var row = new QuestionBankEntity
        {
            Id = Guid.NewGuid(),
            Kind = QuestionKind.TEXT,
            QuestionText = "Thủ đô?",
            Payload = JsonSerializer.SerializeToElement(JsonDocument.Parse(payload).RootElement),
            Status = QuestionStatus.PUBLISHED,
            Tags = [],
            CreatedBy = Guid.NewGuid(),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        var sanitized = QuestionView.Sanitize(row);
        Assert.Equal(QuestionKind.TEXT, sanitized.Kind);
        Assert.Equal("Thủ đô?", sanitized.QuestionText);

        var read = Assert.IsType<QuestionPayload.Text>(row.PayloadValue);
        Assert.Equal(expected, read.AcceptedAnswers);
    }

    [Theory]
    [MemberData(nameof(LegacyShapes))]
    public async Task AMatchSnapshotWithALegacyPayloadStillOpens(string payload, string[] expected)
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db, payload);

        var match = await db.Matches.FirstAsync(m => m.Id == seeded.MatchId);
        match.Questions = JsonDefaults.Serialize(new List<MatchQuestion>
        {
            new()
            {
                Id = "q1",
                RoundId = "ve-dich",
                TurnId = "phase1",
                Position = 0,
                Mode = QuestionMode.text,
                Kind = QuestionKind.TEXT,
                QuestionText = "Thủ đô?",
                Points = 20,
                Payload = JsonSerializer.Deserialize<QuestionPayload>(payload, JsonDefaults.Options)!,
                SourceId = seeded.QuestionId.ToString()
            }
        });
        match.Status = MatchStatus.FINISHED;
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        var reloaded = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == seeded.MatchId);
        var question = Assert.Single(reloaded.QuestionsList);
        Assert.Equal(expected, Assert.IsType<QuestionPayload.Text>(question.Payload).AcceptedAnswers);

        await new MatchScoringService(db).ScoreMatchAsync(seeded.MatchId, reloaded);
        db.ChangeTracker.Clear();

        var results = await db.MatchResults.AsNoTracking().FirstAsync(r => r.MatchId == seeded.MatchId);
        Assert.Empty(JsonDefaults.Deserialize<List<ResultEntry>>(results.Results) ?? []);
    }

}
