using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Modules;

// A ticked seat with no submitted answer is graded wrong (0 points) and the
// question still finalizes — the verdict is never dropped in silence, and
// finalize never refuses with NO_ANSWER because of it.
public class ButPhaFinalizeTests
{
    private static readonly RoundRules.ButPhaRules Rules = RuleBatches.ButPha;
    private static readonly string Now = "2026-01-01T12:00:00.000Z";

    private static ButPhaState OpenState() =>
        ButPhaTurn.OpenCurrentQuestion(
            ButPhaTurn.StartButPha(["bp-1", "bp-2", "bp-3", "bp-4"], Rules), Now);

    private static ButPhaApplier.ButPhaContext Ctx(List<AnswerDraft> drafts) =>
        new("operator-1", "but-pha", Now, Rules, ["bp-1", "bp-2", "bp-3", "bp-4"], drafts);

    [Fact]
    public void ASeatThatNeverAnsweredIsGradedWrongAndTheQuestionStillFinalizes()
    {
        var drafts = new List<AnswerDraft> { new("a", 12_000) };

        var (next, facts) = ButPhaApplier.Apply(
            OpenState(),
            new LiveAction.ButPhaFinalize("bp-1", [("a", true), ("ghost", true)]),
            Ctx(drafts));

        var answers = next.Answers["bp-1"];
        Assert.Equal(2, answers.Count);
        Assert.False(answers.Single(a => a.PlayerId == "ghost").Correct);
        Assert.True(next.Points["bp-1"]["a"] > 0);
        Assert.Equal(0, next.Points["bp-1"]["ghost"]);

        var ghostFact = facts.OfType<JudgeFact>().Single(f => f.UserId == "ghost");
        Assert.Equal(Verdict.INCORRECT, ghostFact.Verdict);
        Assert.Equal(0, ghostFact.PointsAwarded);
    }

    [Fact]
    public void TheAnsweredSeatKeepsItsVerdictAndItsTime()
    {
        var drafts = new List<AnswerDraft> { new("a", 12_000), new("b", 4_000) };

        var (next, _) = ButPhaApplier.Apply(
            OpenState(),
            new LiveAction.ButPhaFinalize("bp-1", [("a", true), ("b", false)]),
            Ctx(drafts));

        var answers = next.Answers["bp-1"].ToDictionary(a => a.PlayerId);
        Assert.True(answers["a"].Correct);
        Assert.Equal(12, answers["a"].AtS);
        Assert.False(answers["b"].Correct);
        Assert.Equal(4, answers["b"].AtS);
    }
}
