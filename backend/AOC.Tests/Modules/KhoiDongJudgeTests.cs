using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Modules;

// The console's Đúng/Sai are always pressable, so a press must land even on a seat
// that never submitted: it is graded wrong, never refused with NO_ANSWER.
public class KhoiDongJudgeTests
{
    private const string Now = "2026-01-01T00:00:00.000Z";

    private static KhoiDongApplier.KhoiDongContext Ctx(List<AnswerDraft> drafts) =>
        new("operator", "khoi-dong", Now, RuleBatches.KhoiDong,
            ["a", "b"],
            [.. Enumerable.Range(1, 12).Select(i => $"p{i}")],
            [.. Enumerable.Range(1, 6).Select(i => $"q{i}")], drafts);

    private static KhoiDongState Phase2()
    {
        var (started, _) = KhoiDongApplier.Apply(
            new KhoiDongState(), new LiveAction.KhoiDongStart(2), Ctx([]));
        // The board starts before its first number: advancing is what puts a
        // question on the table.
        var (opened, _) = KhoiDongApplier.Apply(
            started, new LiveAction.KhoiDongNextQuestion(), Ctx([]));
        return opened;
    }

    [Fact]
    public void A_player_who_answered_earns_the_points()
    {
        var (_, facts) = KhoiDongApplier.Apply(
            Phase2(), new LiveAction.KhoiDongJudge("a", true), Ctx([new AnswerDraft("a", 1200)]));

        var judge = Assert.Single(facts.OfType<JudgeFact>());
        Assert.Equal(Verdict.CORRECT, judge.Verdict);
        Assert.Equal(RuleBatches.KhoiDong.PointsPerCorrect, judge.PointsAwarded);
    }

    [Fact]
    public void A_seat_that_never_answered_is_graded_wrong_instead_of_refused()
    {
        var (_, facts) = KhoiDongApplier.Apply(
            Phase2(), new LiveAction.KhoiDongJudge("b", false), Ctx([]));

        var judge = Assert.Single(facts.OfType<JudgeFact>());
        Assert.Equal("b", judge.UserId);
        Assert.Equal(Verdict.INCORRECT, judge.Verdict);
        Assert.Equal(0, judge.PointsAwarded);
    }

    [Fact]
    public void A_tick_cannot_pay_a_missing_answer()
    {
        var (_, facts) = KhoiDongApplier.Apply(
            Phase2(), new LiveAction.KhoiDongJudge("b", true), Ctx([]));

        var judge = Assert.Single(facts.OfType<JudgeFact>());
        Assert.Equal(Verdict.INCORRECT, judge.Verdict);
        Assert.Equal(0, judge.PointsAwarded);
    }
}
