using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Modules;

public class VeDichJudgeBatchTests
{
    private const string Now = "2026-01-01T00:00:00.000Z";

    private static VeDichQuestion Question(string id, int value) => new()
    {
        Id = id,
        Value = value
    };

    private static List<VeDichQuestion> Cells(int value, int count)
    {
        var list = new List<VeDichQuestion>();
        for (var i = 1; i <= count; i++) list.Add(Question($"{value}-{i}", value));
        return list;
    }

    private static VeDichState Phase1Open()
    {
        var state = VeDichTurn.CreateVeDich(
            [.. Cells(20, 6), .. Cells(30, 6), .. Cells(40, 4), .. Cells(50, 4)],
            [
                new VeDichPlayerState { Id = "a", Score = 0, Powers = PowerSet.Fresh() },
                new VeDichPlayerState { Id = "b", Score = 0, Powers = PowerSet.Fresh() }
            ]);
        return VeDichTurn.PickPhase1(state, "a", "20-1");
    }

    private static VeDichApplier.VeDichContext Ctx(List<AnswerDraft> drafts) =>
        new("operator", "ve-dich", Now, RuleBatches.VeDich, [], [], drafts);

    [Fact]
    public void EverySeatIsGradedByTheOneBatch()
    {
        var drafts = new List<AnswerDraft> { new("a", 1200) };

        var (_, facts) = VeDichJudgeBatch.Apply(
            Phase1Open(),
            new LiveAction.VeDichJudgeAll([("a", true), ("b", false)]),
            Ctx(drafts));

        var judges = facts.OfType<JudgeFact>().ToList();
        Assert.Equal(2, judges.Count);
        Assert.Equal(Verdict.CORRECT, judges.Single(j => j.UserId == "a").Verdict);
        Assert.Equal(20, judges.Single(j => j.UserId == "a").PointsAwarded);
        Assert.Equal(Verdict.INCORRECT, judges.Single(j => j.UserId == "b").Verdict);
        Assert.Equal(-10, judges.Single(j => j.UserId == "b").PointsAwarded);
    }

    [Fact]
    public void TheTickIsTheVerdict_EvenForASeatThatNeverAnswered()
    {
        var (_, facts) = VeDichJudgeBatch.Apply(
            Phase1Open(),
            new LiveAction.VeDichJudgeAll([("a", false), ("ghost", true)]),
            Ctx([]));

        var judges = facts.OfType<JudgeFact>().ToDictionary(j => j.UserId);
        // No draft, no tick: the seat still loses the value.
        Assert.Equal(Verdict.INCORRECT, judges["a"].Verdict);
        // No draft, but ticked correct: judging never requires an answer.
        Assert.Equal(Verdict.CORRECT, judges["ghost"].Verdict);
        Assert.Equal(20, judges["ghost"].PointsAwarded);
    }

    [Fact]
    public void AnEmptyBatchGradesNobody()
    {
        var (_, facts) = VeDichJudgeBatch.Apply(
            Phase1Open(), new LiveAction.VeDichJudgeAll([]), Ctx([]));

        Assert.Empty(facts);
    }
}
