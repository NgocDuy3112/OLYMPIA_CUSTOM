using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// `answer.regrade` used to move points only, so a wrong verdict stayed wrong for
/// good. It now carries an optional verdict: CORRECT, INCORRECT, or absent.
/// </summary>
public class RegradeVerdictTests
{
    private sealed record Seeded(
        McpToolHarness Harness,
        Guid TournamentId,
        Guid MatchId,
        Guid QuestionId,
        Guid PlayerId,
        Guid OwnerId);

    /// <summary>An answer the contestant actually submitted, unless <paramref name="answered"/>
    /// is false — then the question sits in the match with no answer row at all.</summary>
    private static async Task<Seeded> SeedAsync(Verdict? verdict, int points, bool answered = true)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var harness = McpToolHarness.Open();
        var ownerId = await harness.SeedUserAsync(UserRole.OPERATOR);
        var playerId = await harness.SeedUserAsync(UserRole.PLAYER);
        var tournamentId = await harness.SeedTournamentAsync(
            ownerId, Visibility.PRIVATE, "but-pha");
        var matchId = await harness.SeedMatchAsync(tournamentId, MatchStatus.LIVE);
        await harness.SeedSeatAsync(matchId, playerId);
        await harness.SeedLiveAsync(matchId, version: 3, roundId: "but-pha");

        var questionId = Guid.NewGuid();
        if (answered)
        {
            harness.Db.Answers.Add(new AnswerEntity
            {
                MatchId = matchId,
                QuestionId = questionId,
                UserId = playerId,
                Value = JsonDefaults.Serialize(new { text = "câu trả lời" }),
                Verdict = verdict,
                PointsAwarded = points
            });
            await harness.Db.SaveChangesAsync();
        }

        return new Seeded(harness, tournamentId, matchId, questionId, playerId, ownerId);
    }

    private static async Task<AnswerEntity> AnswerOfAsync(Seeded seeded)
    {
        seeded.Harness.Db.ChangeTracker.Clear();
        return await seeded.Harness.Db.Answers.AsNoTracking().FirstAsync(a =>
            a.MatchId == seeded.MatchId
            && a.QuestionId == seeded.QuestionId
            && a.UserId == seeded.PlayerId);
    }

    private static LiveAction.Regrade Regrade(Seeded seeded, int delta, Verdict? verdict) =>
        new(seeded.QuestionId.ToString(), seeded.PlayerId.ToString(), delta, verdict);

    private static async Task RemoveAsync(Seeded seeded)
    {
        var db = seeded.Harness.Db;
        db.Answers.RemoveRange(db.Answers.Where(a => a.MatchId == seeded.MatchId));
        db.MatchLive.RemoveRange(db.MatchLive.Where(l => l.MatchId == seeded.MatchId));
        await db.SaveChangesAsync();
        db.Matches.RemoveRange(db.Matches.Where(m => m.Id == seeded.MatchId));
        db.Tournaments.RemoveRange(db.Tournaments.Where(t => t.Id == seeded.TournamentId));
        await db.SaveChangesAsync();
        db.Users.RemoveRange(db.Users.Where(u =>
            u.Id == seeded.PlayerId || u.Id == seeded.OwnerId));
        await db.SaveChangesAsync();
    }

    [DbFact]
    public async Task A_regrade_corrects_a_wrong_verdict_and_writes_the_points_it_was_sent()
    {
        var seeded = await SeedAsync(Verdict.INCORRECT, points: 0);
        try
        {
            var applied = await seeded.Harness.Live.ApplyLiveActionAsync(
                seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, 10, Verdict.CORRECT),
                seeded.OwnerId);

            var answer = await AnswerOfAsync(seeded);
            Assert.Equal(Verdict.CORRECT, answer.Verdict);
            Assert.Equal(10, answer.PointsAwarded);

            var change = Assert.Single(applied.VerdictChanges);
            Assert.Equal(Verdict.INCORRECT, change.Previous);
            Assert.Equal(Verdict.CORRECT, change.Verdict);
            Assert.Equal(seeded.PlayerId.ToString(), change.PlayerId);
            Assert.Equal(seeded.QuestionId.ToString(), change.QuestionId);
            Assert.Equal("but-pha", change.RoundId);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_regrade_without_a_verdict_keeps_the_stored_one()
    {
        var seeded = await SeedAsync(Verdict.INCORRECT, points: 0);
        try
        {
            var applied = await seeded.Harness.Live.ApplyLiveActionAsync(
                seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, 5, null), seeded.OwnerId);

            var answer = await AnswerOfAsync(seeded);
            Assert.Equal(Verdict.INCORRECT, answer.Verdict);
            Assert.Equal(5, answer.PointsAwarded);
            Assert.Empty(applied.VerdictChanges);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_regrade_that_repeats_the_stored_verdict_is_not_a_change()
    {
        var seeded = await SeedAsync(Verdict.CORRECT, points: 10);
        try
        {
            var applied = await seeded.Harness.Live.ApplyLiveActionAsync(
                seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, 0, Verdict.CORRECT),
                seeded.OwnerId);

            Assert.Empty(applied.VerdictChanges);
            Assert.Equal(Verdict.CORRECT, (await AnswerOfAsync(seeded)).Verdict);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_regrade_does_not_recompute_the_points_from_the_verdict()
    {
        // CORRECT with a 0 delta: a recompute would hand out the full score, but the
        // caller said 0 points, so 0 points is what the record keeps.
        var seeded = await SeedAsync(Verdict.INCORRECT, points: 0);
        try
        {
            await seeded.Harness.Live.ApplyLiveActionAsync(
                seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, 0, Verdict.CORRECT),
                seeded.OwnerId);

            var answer = await AnswerOfAsync(seeded);
            Assert.Equal(Verdict.CORRECT, answer.Verdict);
            Assert.Equal(0, answer.PointsAwarded);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_question_nobody_answered_takes_points_too()
    {
        var seeded = await SeedAsync(verdict: null, points: 0, answered: false);
        try
        {
            var applied = await seeded.Harness.Live.ApplyLiveActionAsync(
                seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, 10, Verdict.CORRECT),
                seeded.OwnerId);

            // The record starts at zero, so the delta is the whole award.
            var answer = await AnswerOfAsync(seeded);
            Assert.Equal(10, answer.PointsAwarded);
            Assert.Equal(Verdict.CORRECT, answer.Verdict);
            Assert.Empty(applied.VerdictChanges);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_deduction_takes_the_question_below_zero_because_the_desk_said_so()
    {
        var seeded = await SeedAsync(verdict: null, points: 0, answered: false);
        try
        {
            await seeded.Harness.Live.ApplyLiveActionAsync(
                seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, -10, Verdict.INCORRECT),
                seeded.OwnerId);

            var answer = await AnswerOfAsync(seeded);
            Assert.Equal(-10, answer.PointsAwarded);
            Assert.Equal(Verdict.INCORRECT, answer.Verdict);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_seat_whose_account_is_gone_is_refused_instead_of_failing_the_batch()
    {
        var seeded = await SeedAsync(Verdict.CORRECT, points: 10);
        try
        {
            // Erasing a contestant cascades their rows away but a played match keeps the
            // seat, so the console can still name it. Writing that id used to hit the
            // foreign key and take the whole SaveChanges down with it.
            var ghost = Guid.NewGuid();
            var match = await seeded.Harness.Db.Matches.FirstAsync(m => m.Id == seeded.MatchId);
            var seats = match.PlayersList;
            seats.Add(new Seat { Kind = "user", UserId = ghost.ToString(), Seed = 9 });
            match.Players = JsonDefaults.Serialize(seats);
            await seeded.Harness.Db.SaveChangesAsync();

            var refused = await Assert.ThrowsAsync<RuleError>(() =>
                seeded.Harness.Live.ApplyLiveActionAsync(
                    seeded.TournamentId, seeded.MatchId, 3,
                    new LiveAction.Regrade(
                        seeded.QuestionId.ToString(), ghost.ToString(), 10, Verdict.CORRECT),
                    seeded.OwnerId));

            Assert.Equal("UNKNOWN_PLAYER", refused.Code);
            // The real seat's row is untouched: the batch rolled back as a whole.
            Assert.Equal(10, (await AnswerOfAsync(seeded)).PointsAwarded);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_seat_with_no_account_is_not_offered_in_the_score_table()
    {
        var seeded = await SeedAsync(Verdict.CORRECT, points: 10);
        try
        {
            var ghost = Guid.NewGuid();
            var match = await seeded.Harness.Db.Matches.FirstAsync(m => m.Id == seeded.MatchId);
            var seats = match.PlayersList;
            seats.Add(new Seat { Kind = "user", UserId = ghost.ToString(), Seed = 9 });
            match.Players = JsonDefaults.Serialize(seats);
            await seeded.Harness.Db.SaveChangesAsync();

            // The lobby is where the ghost seat showed up in production: a paused read.
            await seeded.Harness.Db.MatchLive
                .Where(l => l.MatchId == seeded.MatchId)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(l => l.State,
                        JsonSerializer.SerializeToElement(new { waiting = true }, JsonApi.Options)));

            var console = await seeded.Harness.Live.ConsoleViewOfAsync(seeded.MatchId);
            Assert.NotNull(console);

            var ids = JsonSerializer
                .SerializeToElement(console.Projection["table"], JsonApi.Options)
                .EnumerateArray()
                .Select(row => row.GetProperty("id").GetString())
                .ToList();

            Assert.Contains(seeded.PlayerId.ToString(), ids);
            Assert.DoesNotContain(ghost.ToString(), ids);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task Correcting_a_score_on_a_paused_round_leaves_the_pause_alone()
    {
        var seeded = await SeedAsync(Verdict.CORRECT, points: 10);
        try
        {
            // Between rounds the live row holds the waiting marker, and the round keeps its
            // id. Expanding that marker into a default round state would make the deck read
            // a started round with no questions in it.
            await seeded.Harness.Db.MatchLive
                .Where(l => l.MatchId == seeded.MatchId)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(l => l.RoundId, "khoi-dong")
                    .SetProperty(l => l.State,
                        JsonSerializer.SerializeToElement(new { waiting = true }, JsonApi.Options)));

            await seeded.Harness.Live.ApplyLiveActionAsync(
                seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, 5, null), seeded.OwnerId);

            Assert.Equal(15, (await AnswerOfAsync(seeded)).PointsAwarded);

            seeded.Harness.Db.ChangeTracker.Clear();
            var live = await seeded.Harness.Db.MatchLive.AsNoTracking()
                .FirstAsync(l => l.MatchId == seeded.MatchId);
            Assert.True(LiveState.IsWaitingMarker(live.State));
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_regrade_off_the_five_point_grid_is_refused()
    {
        var seeded = await SeedAsync(Verdict.CORRECT, points: 10);
        try
        {
            var error = await Assert.ThrowsAsync<RuleError>(() =>
                seeded.Harness.Live.ApplyLiveActionAsync(
                    seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, -3, null),
                    seeded.OwnerId));

            Assert.Equal("DELTA_STEP", error.Code);
            Assert.Equal(10, (await AnswerOfAsync(seeded)).PointsAwarded);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_record_created_without_a_verdict_still_carries_one()
    {
        // Ending a round refuses while any answer has no verdict, so the row this regrade
        // creates must not be the thing that blocks the round.
        var seeded = await SeedAsync(verdict: null, points: 0, answered: false);
        try
        {
            await seeded.Harness.Live.ApplyLiveActionAsync(
                seeded.TournamentId, seeded.MatchId, 3, Regrade(seeded, 10, null), seeded.OwnerId);

            Assert.Equal(Verdict.CORRECT, (await AnswerOfAsync(seeded)).Verdict);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    private static LiveAction? Parse(string json)
        => JsonSerializer.Deserialize<LiveAction>(json, JsonApi.Options);

    [Fact]
    public void A_regrade_carries_the_verdict_it_was_sent()
    {
        var action = Parse(
            """{"kind":"answer.regrade","questionId":"q1","playerId":"u1","delta":10,"verdict":"CORRECT"}""");

        var regrade = Assert.IsType<LiveAction.Regrade>(action);
        Assert.Equal(Verdict.CORRECT, regrade.Verdict);
        Assert.Equal(10, regrade.Delta);
    }

    [Fact]
    public void A_regrade_without_a_verdict_parses_with_none()
    {
        var action = Parse(
            """{"kind":"answer.regrade","questionId":"q1","playerId":"u1","delta":-5}""");

        Assert.Null(Assert.IsType<LiveAction.Regrade>(action).Verdict);
    }

    [Fact]
    public void An_unknown_regrade_verdict_is_refused()
    {
        var error = Assert.Throws<JsonException>(() => Parse(
            """{"kind":"answer.regrade","questionId":"q1","playerId":"u1","delta":10,"verdict":"MAYBE"}"""));

        Assert.Contains("invalid value for 'verdict'", error.Message);
    }

    [Fact]
    public void A_regrade_verdict_that_is_not_a_known_name_is_refused()
    {
        Assert.Throws<JsonException>(() => Parse(
            """{"kind":"answer.regrade","questionId":"q1","playerId":"u1","delta":10,"verdict":1}"""));
        Assert.Throws<JsonException>(() => Parse(
            """{"kind":"answer.regrade","questionId":"q1","playerId":"u1","delta":10,"verdict":"correct"}"""));
    }

    [Fact]
    public void The_regrade_audit_detail_carries_the_new_verdict()
    {
        var action = new LiveAction.Regrade("q1", "u1", 10, Verdict.CORRECT);

        var (name, details) = action.Describe("but-pha")!.Value;

        Assert.Equal("answer_regraded", name);
        var regrade = Assert.IsType<LiveAction.RegradeDetails>(details);
        Assert.Equal(Verdict.CORRECT, regrade.Verdict);
        Assert.Equal(10, regrade.Delta);
    }
}
