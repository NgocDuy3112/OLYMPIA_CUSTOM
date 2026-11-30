using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Scoring;
using AOC.Domain.Gameplay.Turns;

namespace AOC.Api.Modules.Live;

public static class VeDichApplier
{
    public sealed record VeDichContext(
        string ActorId, string RoundId, string Now, RoundRules.VeDichRules Rules,
        List<VeDichQuestion> Questions, List<(string Id, int Score)> Players);

    public static (VeDichState State, List<LiveFact> Facts) Apply(
        VeDichState state, LiveAction action, VeDichContext ctx)
    {
        // An assigned duel ends by itself when nobody answers (§7.4): the clock pays the
        // nobody-buzzed row and the question leaves the board, right before whatever the
        // console pressed next. Nothing else has to be pushed for it to happen.
        var facts = new List<LiveFact>();
        var settled = VeDichTurn.SettleExpiredDuel(state, ctx.Now, out var didSettle);
        if (didSettle)
        {
            var duel = state.Open!;
            facts.AddRange(SeatFacts(duel, VeDichTurn.NobodyBuzzed(duel, ctx.Rules)));
        }

        var (next, actionFacts) = ApplyAction(settled, action, ctx);
        facts.AddRange(actionFacts);
        return (next, facts);
    }

    private static List<LiveFact> SeatFacts(
        OpenQuestion open, IReadOnlyList<VeDichTurn.SeatPayout> payout)
        => [.. payout.Select(seat => (LiveFact)Facts.Oral(
            open.Question.Id, seat.Id, seat.Correct ? Verdict.CORRECT : Verdict.INCORRECT, seat.Points))];

    private static (VeDichState State, List<LiveFact> Facts) ApplyAction(
        VeDichState state, LiveAction action, VeDichContext ctx)
    {
        switch (action)
        {
            case LiveAction.VeDichStart start:
            {
                // Phase 2 opens the board left after phase 1 — rebuilding it would
                // put already-scored questions back in play. The engine state comes
                // from the live row when the round was already started.
                if (start.Phase == 2 && state.Players.Count > 0)
                    return (VeDichTurn.BeginPhase2(WithScores(state, ctx.Players)), []);

                var players = ctx.Players.Select(p => new VeDichPlayerState
                {
                    Id = p.Id,
                    Score = p.Score,
                    Powers = PowerSet.Fresh()
                }).ToList();
                var created = VeDichTurn.CreateVeDich(ctx.Questions, players, ctx.Rules);
                if (start.Phase == 2)
                    return (VeDichTurn.BeginPhase2(created), []);
                return (created, []);
            }

            case LiveAction.VeDichPick pick:
            {
                var next = VeDichTurn.PickPhase1(state, pick.PlayerId, pick.QuestionId, ctx.Now);
                return (next,
                    [Facts.Pick(pick.QuestionId, pick.PlayerId, ctx.RoundId, "phase-1", 1)]);
            }

            case LiveAction.VeDichPickBatch pickBatch:
            {
                var next = VeDichTurn.PickPhase2(state, pickBatch.PlayerId, pickBatch.QuestionIds);
                // The pick order is the order inside the batch — the round no longer
                // keeps a turn counter to number it by.
                var facts = pickBatch.QuestionIds
                    .Select((q, index) => (LiveFact)Facts.Pick(
                        q, pickBatch.PlayerId, ctx.RoundId, "phase-2", index + 1))
                    .ToList();
                return (next, facts);
            }

            case LiveAction.VeDichConfirmPicks:
                return (VeDichTurn.ConfirmPicks(state), []);

            case LiveAction.VeDichDeclarePower declare:
                return (VeDichTurn.DeclarePower(state, declare.PlayerId, declare.PowerValue, declare.TargetId), []);

            case LiveAction.VeDichOpenQuestion openQuestion:
            {
                var answerer = VeDichTurn.CurrentPlayer(state).Id;
                var staged = state.Players.First(p => p.Id == answerer).Powers.Staged;
                var next = VeDichTurn.OpenPhase2Question(state, openQuestion.QuestionId, ctx.Now);
                if (staged is null) return (next, []);
                var facts = new List<LiveFact>
                {
                    Facts.Power(openQuestion.QuestionId, next.Open!.Answerer, ctx.RoundId,
                        staged.Power, staged.TargetId)
                };
                return (next, facts);
            }

            case LiveAction.VeDichPickRound pickRound:
                // No PICK fact here: phase 1 picks one shared batch for the whole
                // board, so the action carries no question→player mapping to attribute
                // an event to (Facts.Pick needs a user id).
                return (VeDichTurn.PickRound(state, pickRound.QuestionIds), []);

            case LiveAction.VeDichOpenPending openPending:
                return (VeDichTurn.OpenPending(state, openPending.QuestionId), []);

            case LiveAction.VeDichSwitchQuestion switchQuestion:
                return (VeDichTurn.SwitchPhase2Question(state, switchQuestion.QuestionId), []);

            case LiveAction.VeDichCloseQuestion:
                return (VeDichTurn.CloseQuestion(state, ctx.Now), []);

            case LiveAction.VeDichNextQuestion:
                return (VeDichTurn.NextQuestion(state), []);

            case LiveAction.VeDichClearPicks:
                return (VeDichTurn.ClearPicks(state), []);

            case LiveAction.VeDichJudge judge:
            {
                var open = state.Open ?? throw new RuleError("NOTHING_OPEN", "no question is open");
                if (state.Phase == 1)
                {
                    // The controller's tick is the verdict: judging never requires an
                    // answer — a seat with no draft is graded exactly as it was ticked.
                    var correct = judge.Correct;
                    var points = VeDichScoring.Points(open.Question.Value, correct, ctx.Rules);
                    return (state, [new JudgeFact(open.Question.Id, judge.PlayerId,
                        correct ? Verdict.CORRECT : Verdict.INCORRECT, points)]);
                }
                // Phase 2 books the points at the press, so the row it writes is the whole
                // payout of the question as it stands — a flipped verdict replaces it.
                var next = VeDichTurn.Judge(state, judge.PlayerId, judge.Correct, ctx.Rules);
                // Only the seats this press pays: re-writing a seat it never touched would
                // overwrite the row that seat already earned.
                return (next, SeatFacts(next.Open!,
                    VeDichTurn.PaidBy(next.Open!, judge.PlayerId, ctx.Rules)));
            }

            case LiveAction.VeDichReveal:
                return (VeDichTurn.RevealQuestion(state, ctx.Now), []);

            case LiveAction.VeDichStartClock:
                return (VeDichTurn.StartClock(state, ctx.Now), []);

            case LiveAction.VeDichCloseCurrentAnswer:
                return (VeDichTurn.CloseCurrentAnswer(state, ctx.Now), []);

            case LiveAction.VeDichBuzz buzz:
            {
                var questionId = state.Open?.Question.Id
                    ?? throw new RuleError("NOTHING_OPEN", "no question is open");
                var next = VeDichTurn.Buzz(state, buzz.PlayerId, ctx.Now);
                var buzzMs = next.Open?.Window.BuzzerMs ?? 0;
                return (next, [Facts.Buzz(questionId, buzz.PlayerId, ctx.RoundId, buzzMs)]);
            }

            case LiveAction.VeDichAdvanceTurn:
                return (VeDichTurn.AdvanceTurn(state), []);

            case LiveAction.VeDichSetTurn setTurn:
                return (VeDichTurn.SetTurn(state, setTurn.PlayerId), []);

            case LiveAction.VeDichBeginPhase2:
                // The turn order sorts by score, so it must see the points judged in
                // phase 1 (the judge action only records them as facts). ctx.Players
                // carries the match totals read from the answers table.
                return (VeDichTurn.BeginPhase2(WithScores(state, ctx.Players)), []);

            case LiveAction.VeDichEndRound:
                return (VeDichTurn.EndVeDich(state), []);

            default:
                throw new RuleError("VALIDATION", $"unhandled ve-dich action {action.Kind}");
        }
    }

    private static VeDichState WithScores(VeDichState state, IReadOnlyList<(string Id, int Score)> players)
    {
        if (players.Count == 0) return state;
        var scores = players.ToDictionary(p => p.Id, p => p.Score);
        return state with
        {
            Players = state.Players
                .Select(p => scores.TryGetValue(p.Id, out var score) ? p with { Score = score } : p)
                .ToList()
        };
    }
}
