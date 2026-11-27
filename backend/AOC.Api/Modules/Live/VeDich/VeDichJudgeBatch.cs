using AOC.Domain.Gameplay.Turns;

namespace AOC.Api.Modules.Live;

/// <summary>
/// One press of "Chấm điểm" grades every seat, and each seat used to arrive as its
/// own message — so the round rang one cue per player, success and miss mixed. The
/// batch keeps the grading one-player-at-a-time (the same rule, through the same
/// applier) while the whole press owns a single message and a single sound.
/// </summary>
public static class VeDichJudgeBatch
{
    public static (VeDichState State, List<LiveFact> Facts) Apply(
        VeDichState state, LiveAction.VeDichJudgeAll batch, VeDichApplier.VeDichContext ctx)
    {
        var next = state;
        var facts = new List<LiveFact>();
        foreach (var (playerId, correct) in batch.Verdicts)
        {
            var (judged, seatFacts) = VeDichApplier.Apply(
                next, new LiveAction.VeDichJudge(playerId, correct), ctx);
            next = judged;
            facts.AddRange(seatFacts);
        }
        return (next, facts);
    }
}
