using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AOC.Tests.Modules;

public class MatchEventAuditTests
{
    private static readonly Guid QuestionA = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid QuestionB = Guid.Parse("22222222-2222-2222-2222-222222222222");

    private static (Guid QuestionId, System.Text.Json.JsonElement Payload) Logged(
        Guid questionId, PowerKind power, string? targetId = null)
    {
        var fact = Facts.Power(questionId.ToString(), "u1", "ve-dich", power, targetId);
        return (questionId, fact.Payload);
    }

    [Fact]
    public void Same_power_on_a_later_question_is_not_a_duplicate()
    {
        // Powers re-arm every turn: STAR used again on another question must still
        // reach the audit log.
        var logged = new[] { Logged(QuestionA, PowerKind.STAR) };

        Assert.False(MatchEventAudit.PowerLogged(logged, QuestionB, "STAR"));
    }

    [Fact]
    public void Replaying_the_same_question_power_is_a_duplicate()
    {
        var logged = new[] { Logged(QuestionA, PowerKind.STAR) };

        Assert.True(MatchEventAudit.PowerLogged(logged, QuestionA, "STAR"));
    }

    [Fact]
    public void Different_power_on_the_same_question_is_not_a_duplicate()
    {
        var logged = new[] { Logged(QuestionA, PowerKind.STAR) };

        Assert.False(MatchEventAudit.PowerLogged(logged, QuestionA, "ASSIGN"));
    }

    [DbFact]
    public async Task The_database_accepts_the_same_power_on_a_later_question()
    {
        // rules §7.4: powers re-arm every turn. The unique index has to say the same as
        // the code check above, or the second declaration is a duplicate-key 500 on a
        // live match instead of a recorded event.
        await AuthTestDb.EnsureSchemaAsync();
        var harness = McpToolHarness.Open();
        using var _ = harness;
        var operatorId = await harness.SeedUserAsync(UserRole.OPERATOR);
        var playerId = await harness.SeedUserAsync(UserRole.PLAYER);
        var tournamentId = await harness.SeedTournamentAsync(operatorId, Visibility.PRIVATE, "ve-dich");
        var matchId = await harness.SeedMatchAsync(tournamentId, MatchStatus.LIVE);

        void Add(Guid questionId)
        {
            harness.Db.MatchEvents.Add(new MatchEventEntity
            {
                MatchId = matchId,
                QuestionId = questionId,
                UserId = playerId,
                RoundId = "ve-dich",
                Kind = MatchEventKind.POWER,
                Payload = Facts.Power(questionId.ToString(), playerId.ToString(), "ve-dich",
                    PowerKind.ASSIGN, null).Payload,
                At = DateTime.UtcNow
            });
        }

        Add(QuestionA);
        await harness.Db.SaveChangesAsync();

        Add(QuestionB);
        await harness.Db.SaveChangesAsync();

        var rows = await harness.Db.MatchEvents
            .Where(e => e.MatchId == matchId && e.Kind == MatchEventKind.POWER)
            .CountAsync();
        Assert.Equal(2, rows);
    }
}
