using AOC.Domain.Contracts;

namespace AOC.Domain.Gameplay.Turns;

public static class VeDichTurn
{
    /// <summary>What one seat is owed for the open question, and the verdict it is owed on.</summary>
    public sealed record SeatPayout(string Id, int Points, bool Correct);

    private static readonly int[] Values = [20, 30, 40, 50];
    private static readonly Dictionary<int, int> BoardComposition = new()
    {
        [20] = 6,
        [30] = 6,
        [40] = 4,
        [50] = 4
    };

    private static VeDichRuleError Err(string code, string message) => new(code, message);

    private static List<string> CompositionDiffs(IReadOnlyList<VeDichQuestion> questions)
    {
        var counted = new Dictionary<int, int>();
        foreach (var q in questions)
            counted[q.Value] = counted.GetValueOrDefault(q.Value) + 1;

        var diffs = new List<string>();
        foreach (var value in Values)
        {
            var want = BoardComposition[value];
            var got = counted.GetValueOrDefault(value);
            if (got != want) diffs.Add($"{value}×{got} (want {want})");
        }
        foreach (var (value, got) in counted)
            if (!Values.Contains(value))
                diffs.Add($"{value}×{got} (not a face value)");
        return diffs;
    }

    public static VeDichState CreateVeDich(
        IReadOnlyList<VeDichQuestion> questions,
        IReadOnlyList<VeDichPlayerState> players,
        RoundRules.VeDichRules? rules = null)
    {
        rules ??= RuleBatches.VeDich;
        var diffs = CompositionDiffs(questions);
        if (diffs.Count > 0)
            throw Err("BOARD_COMPOSITION",
                $"ve-dich needs 6×20, 6×30, 4×40, 4×50 — got {string.Join(", ", diffs)}");

        bool IsChung(VeDichQuestion q) => q.Value == 20 || q.Value == 30;
        return new VeDichState
        {
            Rules = rules,
            Phase = 1,
            Players = OrderForPhase(players, 1),
            Remaining = questions.Where(IsChung).ToList(),
            Deferred = questions.Where(q => !IsChung(q)).ToList()
        };
    }

    public static bool Phase1Complete(VeDichState state)
    {
        // Model A: the console confirms one question per player, then walks that
        // batch question by question. Phase 1 ends when the whole confirmed batch
        // has been played out — not after N turns.
        if (state.Phase != 1 || state.Open is not null) return false;
        if (state.PendingPicks.Count > 0) return false;
        var batch = state.TurnQuestions ?? [];
        // Legacy turn-by-turn states have no confirmed batch: they are done once
        // every player had a turn (and at least one question was played).
        if (batch.Count == 0)
            return state.Played.Count > 0 && state.Played.Count >= state.Players.Count;
        return batch.All(q => state.Played.Any(p => p.Id == q.Id));
    }

    public static bool Phase1Untouched(VeDichState state)
        => state.Phase == 1 && state.Open is null
            && state.PendingPicks.Count == 0 && state.Played.Count == 0;

    /// <summary>Phase 2 has no turn schedule of its own: the console designates who
    /// plays and ends the turn. The half-round is done once the board has no
    /// question left to hand out.</summary>
    public static bool Phase2Complete(VeDichState state)
        => state.Phase == 2 && state.Open is null
            && state.PendingPicks.Count == 0 && state.Remaining.Count == 0;

    public static VeDichState BeginPhase2(VeDichState state)
    {
        if (state.Phase != 1) throw Err("WRONG_PHASE", "already in phase 2");
        if (state.Ended) throw Err("WRONG_PHASE", "the round has already ended");
        if (!Phase1Complete(state) && !Phase1Untouched(state))
            throw Err("PHASE1_INCOMPLETE", "phase 1 is not complete");
        var remaining = new List<VeDichQuestion>(state.Remaining);
        remaining.AddRange(state.Deferred ?? []);
        return state with
        {
            Phase = 2,
            Remaining = remaining,
            Deferred = [],
            Players = OrderForPhase(state.Players, 2),
            SelectedPlayerId = null,
            PendingPicks = [],
            TurnQuestions = [],
            Open = null,
            TurnPicked = 0,
            PicksConfirmed = false
        };
    }

    public static VeDichState EndVeDich(VeDichState state)
        => state.Ended
            ? state
            : state with { Ended = true, Open = null };

    public static List<VeDichPlayerState> OrderForPhase(IReadOnlyList<VeDichPlayerState> players, int phase)
    {
        var sorted = players.ToList();
        sorted.Sort((a, b) => phase == 1
            ? b.Score.CompareTo(a.Score)
            : a.Score.CompareTo(b.Score));
        return sorted;
    }

    /// <summary>Whose turn it is, or null when nobody holds one. Phase 2 has no
    /// roster pointer: the console designates the player, so the selection is the
    /// only answer. Phase 1 walks the roster in roster order — the player whose
    /// pick slot is next is the one the played questions have not reached yet.</summary>
    public static VeDichPlayerState? TurnPlayer(VeDichState state)
    {
        if (state.Phase == 1)
            return state.Played.Count < state.Players.Count
                ? state.Players[state.Played.Count]
                : null;
        if (state.SelectedPlayerId is null) return null;
        return state.Players.FirstOrDefault(p => p.Id == state.SelectedPlayerId);
    }

    /// <summary>The player who must do the next turn-bound thing. Fails fast when
    /// the console has not designated anyone — guessing a seat would hand a player
    /// questions and powers the operator never gave them.</summary>
    public static VeDichPlayerState CurrentPlayer(VeDichState state)
        => TurnPlayer(state) ?? throw Err("NO_TURN", "no player is designated for this turn");

    public static VeDichState PickPhase1(VeDichState state, string playerId, string questionId, string? nowIso = null)
    {
        if (state.Phase != 1) throw Err("WRONG_PHASE", "pickPhase1 only applies in Phase 1");
        if (state.Open is not null) throw Err("ALREADY_OPEN", "a question is already open");
        if (CurrentPlayer(state).Id != playerId) throw Err("NOT_YOUR_TURN", "not this player's turn");

        var question = state.Remaining.FirstOrDefault(q => q.Id == questionId);
        if (question is null) throw Err("INVALID_QUESTION", $"question {questionId} is not available");
        if (question.Value != 20 && question.Value != 30)
            throw Err("INVALID_QUESTION", "phase 1 only plays 20- and 30-point questions");

        return state with
        {
            Remaining = state.Remaining.Where(q => q.Id != questionId).ToList(),
            Open = new OpenQuestion
            {
                Question = question,
                Answerer = playerId,
                Power = null,
                Window = AnswerWindow.OralCurrentTurn(playerId),
                Revealed = false
            }
        };
    }

    public static VeDichState PickPhase2(VeDichState state, string playerId, IReadOnlyList<string> questionIds)
    {
        if (state.Phase != 2) throw Err("WRONG_PHASE", "pickPhase2 only applies in Phase 2");
        if (state.Open is not null) throw Err("ALREADY_OPEN", "a question is already open");
        if (CurrentPlayer(state).Id != playerId) throw Err("NOT_YOUR_TURN", "not this player's turn");
        if (questionIds.Count > state.Rules.PickCount)
            throw Err("INVALID_QUESTION", $"Phase 2 takes at most {state.Rules.PickCount} picks");
        if (questionIds.Distinct().Count() != questionIds.Count)
            throw Err("INVALID_QUESTION", "picks must be distinct");

        var pool = state.Remaining.Concat(state.PendingPicks).ToList();
        var picks = questionIds.Select(id => pool.FirstOrDefault(r => r.Id == id)
            ?? throw Err("INVALID_QUESTION", $"question {id} is not available")).ToList();

        return state with
        {
            Remaining = pool.Where(q => !questionIds.Contains(q.Id)).ToList(),
            PendingPicks = picks,
            TurnQuestions = picks,
            TurnPicked = questionIds.Count,
            PicksConfirmed = false
        };
    }

    public static VeDichState ConfirmPicks(VeDichState state)
    {
        if (state.Open is not null) throw Err("ALREADY_OPEN", "a question is already open");
        if (state.PendingPicks.Count == 0) throw Err("NOTHING_PICKED", "pick the questions first");
        // L6: the chung board gives every player one question of their own before
        // the console confirms the batch.
        if (state.Phase == 1 && state.PendingPicks.Count != state.Players.Count)
            throw Err("INVALID_PICKS",
                $"phase 1 confirms one question per player — picked {state.PendingPicks.Count} for {state.Players.Count} players");
        return state with { PicksConfirmed = true };
    }

    public static VeDichState PickRound(VeDichState state, IReadOnlyList<string> questionIds)
    {
        if (state.Phase != 1) throw Err("WRONG_PHASE", "pickRound only applies in Phase 1");
        if (state.Open is not null) throw Err("ALREADY_OPEN", "a question is already open");
        if (questionIds.Count > state.Players.Count)
            throw Err("WRONG_COUNT", $"at most {state.Players.Count} questions — one per player");
        if (questionIds.Distinct().Count() != questionIds.Count)
            throw Err("INVALID_QUESTION", "picks must be distinct");

        var pool = state.Remaining.Concat(state.PendingPicks).ToList();
        var picks = new List<VeDichQuestion>();
        foreach (var id in questionIds)
        {
            var question = pool.FirstOrDefault(q => q.Id == id)
                ?? throw Err("INVALID_QUESTION", $"question {id} is not available");
            if (question.Value != 20 && question.Value != 30)
                throw Err("INVALID_QUESTION", "phase 1 only plays 20- and 30-point questions");
            picks.Add(question);
        }

        return state with
        {
            Remaining = pool.Where(q => !questionIds.Contains(q.Id)).ToList(),
            PendingPicks = picks,
            TurnQuestions = picks,
            PicksConfirmed = false
        };
    }

    public static VeDichState OpenPending(VeDichState state, string questionId)
    {
        if (state.Phase != 1) throw Err("WRONG_PHASE", "openPending only applies in Phase 1");
        // Model A: the console confirms the batch before any question of it goes
        // on stage — an unconfirmed pick set is still editable (pickRound/clearPicks).
        if (!state.PicksConfirmed)
            throw Err("PICKS_NOT_CONFIRMED", "confirm the picked questions first");
        var question = state.PendingPicks.FirstOrDefault(q => q.Id == questionId)
            ?? throw Err("INVALID_QUESTION", $"question {questionId} is not picked");
        var pending = state.PendingPicks.Where(q => q.Id != questionId).ToList();

        if (state.Open is not null)
        {
            var open = state.Open;
            if (!Swappable(open))
                throw Err("ALREADY_OPEN", "the question already started — finish it first");
            pending.Insert(0, open.Question);
        }

        return state with
        {
            PendingPicks = pending,
            Open = new OpenQuestion
            {
                Question = question,
                Answerer = "",
                Power = null,
                Window = AnswerWindow.TypedEveryone(
                    RoundRules.VeDichClockSeconds(state.Rules, question.Value) ?? 30),
                Revealed = false
            }
        };
    }

    public static VeDichState SwitchPhase2Question(VeDichState state, string questionId)
    {
        if (state.Phase != 2) throw Err("WRONG_PHASE", "switchQuestion only applies in Phase 2");
        if (state.Open is null) throw Err("NOTHING_OPEN", "no question is open");
        var open = state.Open;
        if (!Swappable(open))
            throw Err("ALREADY_OPEN", "the question already started — finish it first");
        if (open.Question.Id == questionId) return state;

        var question = state.PendingPicks.FirstOrDefault(q => q.Id == questionId)
            ?? throw Err("INVALID_QUESTION", $"question {questionId} is not picked");

        return state with
        {
            PendingPicks = state.PendingPicks
                .Where(q => q.Id != questionId)
                .Concat([open.Question])
                .ToList(),
            Open = open with
            {
                Question = question,
                Revealed = false,
                Window = Reclocked(open.Window, question, state.Rules)
            }
        };
    }

    /// <summary>An assigned duel stamps its window with the question's bucket clock when the
    /// question opens, so swapping the question must re-stamp it — §7.4: the race runs on
    /// "đồng hồ của câu", not on the clock of the question that just left the stage. The oral
    /// window carries no clock yet (StartClock reads whichever question is open then), so it
    /// is left exactly as it is.</summary>
    private static AnswerWindow Reclocked(
        AnswerWindow window, VeDichQuestion question, RoundRules.VeDichRules rules)
    {
        if (window.Eligibility != AnswerEligibility.Pair) return window;
        if (window.Mode != AnswerMode.Buzz)
            throw Err("INVALID_WINDOW", "an assigned window must be a buzz window");
        if (window.PairA is null || window.PairB is null)
            throw Err("INVALID_WINDOW", "an assigned window needs both sides of the duel");

        return AnswerWindow.BuzzPair(window.PairA, window.PairB,
            RoundRules.VeDichClockSeconds(rules, question.Value) ?? rules.BuzzWindowS);
    }

    /// <summary>Closing a question is the operator's act, never the engine's (rules §7.4).
    /// Phase 1 closes as soon as the question has been played. Phase 2 has three more
    /// things to wait for — the oral answer is closed, a buzz window that opened is no
    /// longer hanging, and every seat this question scores already holds a verdict — so a
    /// question can never leave the board with a seat ungraded.</summary>
    public static VeDichState CloseQuestion(VeDichState state, string? nowIso = null)
    {
        if (state.Open is not { } open) return state;
        // Mirrors phase 2: a question nobody has seen or clocked yet is not played,
        // and closing it would mark it played for good (burning a board question).
        if (!open.Revealed) throw Err("NOT_REVEALED", "reveal the question first");
        if (!open.Window.HasStarted)
            throw Err("CLOCK_NOT_STARTED", "the question's clock has not started yet");
        if (state.Phase == 2)
        {
            if (open.Window.Mode == AnswerMode.Oral)
                throw Err("ANSWER_WINDOW_OPEN",
                    "close the answer (Mở chuông) before closing the question");
            if (open.Window.Buzzer is null && nowIso is not null && open.Window.IsOpen(nowIso))
                throw Err("BUZZ_WINDOW_OPEN",
                    "the buzz window is still running — wait for the press or the clock");
            foreach (var seat in GradeableSeats(open))
            {
                if (!open.Verdicts.ContainsKey(seat))
                    throw Err("UNJUDGED",
                        $"{seat} has no verdict yet — grade every seat before closing the question");
            }
        }
        // A closed question has been played: it leaves every pool for good, so
        // neither a later advance nor phase 2 can pick it up again.
        var question = open.Question;
        return state with
        {
            Open = null,
            PendingPicks = state.PendingPicks.Where(q => q.Id != question.Id).ToList(),
            Played = MarkPlayed(state.Played, question)
        };
    }

    public static VeDichState NextQuestion(VeDichState state)
    {
        if (state.Phase != 1) throw Err("WRONG_PHASE", "nextQuestion only applies in Phase 1");
        if (state.Open is not null) throw Err("ALREADY_OPEN", "a question is already open");
        if (state.PendingPicks.Count == 0)
            throw Err("NO_PICKS", "no questions are picked");
        if (!state.PicksConfirmed)
            throw Err("PICKS_NOT_CONFIRMED", "confirm the picked questions first");

        var next = state.PendingPicks[0];
        return state with
        {
            PendingPicks = state.PendingPicks.Skip(1).ToList(),
            Open = new OpenQuestion
            {
                Question = next,
                Answerer = "",
                Power = null,
                Window = AnswerWindow.TypedEveryone(
                    RoundRules.VeDichClockSeconds(state.Rules, next.Value) ?? 30),
                Revealed = false
            }
        };
    }

    public static VeDichState ClearPicks(VeDichState state)
    {
        if (state.Phase != 1) throw Err("WRONG_PHASE", "clearPicks only applies in Phase 1");
        if (state.Open is not null) throw Err("ALREADY_OPEN", "a question is open — play it out first");
        if (state.PendingPicks.Count == 0) return state;
        return state with
        {
            Remaining = state.Remaining.Concat(state.PendingPicks).ToList(),
            PendingPicks = [],
            // The strip is the confirmed batch: clearing the picks clears it too,
            // otherwise the console keeps showing questions that went back to the board.
            TurnQuestions = [],
            PicksConfirmed = false
        };
    }

    public static VeDichState DeclarePower(
        VeDichState state,
        string playerId,
        PowerKind? power,
        string? targetId = null)
    {
        if (state.Phase != 2)
            throw Err("WRONG_PHASE_FOR_POWER", "powers only exist in Về đích Riêng (phase 2)");
        if (state.Open is not null)
            throw Err("ALREADY_OPEN", "the question already started — powers are off");
        if (CurrentPlayer(state).Id != playerId)
            throw Err("NOT_YOUR_TURN", "only the current player's power may be staged");
        if (state.PendingPicks.Count == 0)
            throw Err("NOTHING_OPEN", "pick the turn's questions first");
        if (power is null)
        {
            // Nothing was spent yet — cancelling hands the turn's power back.
            var cleared = state.Players.Select(p => p.Id == playerId
                ? p with { Powers = p.Powers.Unstage() }
                : p).ToList();
            return state with { Players = cleared };
        }

        if (power == PowerKind.ASSIGN)
        {
            if (targetId is null) throw Err("INVALID_TARGET", "ASSIGN needs a player to hand the question to");
            if (targetId == playerId) throw Err("INVALID_TARGET", "you cannot assign the question to yourself");
            if (!state.Players.Any(p => p.Id == targetId))
                throw Err("INVALID_TARGET", $"{targetId} is not playing this round");
        }

        var owner = state.Players.First(p => p.Id == playerId);
        // An empty set means the turn's single power was already spent.
        if (owner.Powers.Available.Count == 0)
            throw Err("POWER_UNAVAILABLE", "the turn's power was already used");
        if (owner.Powers.UsedThisTurn)
            throw Err("ONE_POWER_PER_TURN", "the turn has already chosen its power");
        if (!owner.Powers.Available.Contains(power.Value))
            throw Err("POWER_UNAVAILABLE", $"{power} already spent");

        var players = state.Players.Select(p => p.Id == playerId
            ? p with { Powers = p.Powers.Stage(power.Value, targetId) }
            : p).ToList();
        return state with { Players = players };
    }

    public static VeDichState OpenPhase2Question(VeDichState state, string questionId, string? nowIso = null)
    {
        if (state.Phase != 2) throw Err("WRONG_PHASE", "openPhase2Question only applies in Phase 2");
        if (state.Open is not null) throw Err("ALREADY_OPEN", "a question is already open");

        var question = state.PendingPicks.FirstOrDefault(q => q.Id == questionId);
        if (question is null)
            throw Err("INVALID_QUESTION", $"question {questionId} is not one of this turn's picks");

        var answerer = CurrentPlayer(state).Id;
        var staged = state.Players.First(p => p.Id == answerer).Powers.Staged;
        var isAssign = staged?.Power == PowerKind.ASSIGN;
        if (isAssign && nowIso is null) throw Err("INVALID_TARGET", "ASSIGN needs the server clock to open the race");
        if (isAssign && staged!.TargetId is null)
            throw Err("INVALID_TARGET", "ASSIGN needs a player to hand the question to");

        AnswerWindow window;
        if (isAssign)
        {
            var clock = RoundRules.VeDichClockSeconds(state.Rules, question.Value) ?? state.Rules.BuzzWindowS;
            window = AnswerWindow.BuzzPair(answerer, staged!.TargetId!, clock);
        }
        else
        {
            window = AnswerWindow.OralCurrentTurn(answerer);
        }

        var players = staged is null
            ? state.Players
            : state.Players.Select(p =>
                p.Id == answerer
                    ? p with { Powers = p.Powers.Spend(staged.Power) with { Staged = null } }
                    : p).ToList();

        return state with
        {
            Players = players,
            PendingPicks = state.PendingPicks.Where(q => q.Id != questionId).ToList(),
            Open = new OpenQuestion
            {
                Question = question,
                Answerer = answerer,
                Power = staged?.Power,
                Window = window,
                Revealed = false
            }
        };
    }

    /// <summary>Revealing shows the question — it never starts a clock and never opens a
    /// bell. A duel's race opens on "Đếm giờ", exactly like every other window (§7.4): the
    /// operator presses the clock, and only then do the two duelists' buzz buttons light.</summary>
    public static VeDichState RevealQuestion(VeDichState state, string _)
    {
        if (state.Open is null) throw Err("NOTHING_OPEN", "no question is open");
        if (state.Open.Revealed) return state;
        return state with { Open = state.Open with { Revealed = true } };
    }

    public static VeDichState StartClock(VeDichState state, string nowIso)
    {
        if (state.Open is null) throw Err("NOTHING_OPEN", "no question is open");
        if (!state.Open.Revealed) throw Err("NOT_REVEALED", "reveal the question first");

        if (state.Open.Window.Locked)
            throw Err("ALREADY_OPEN", "the answer window is locked");
        // The clock is a budget, not a stopwatch: starting it again would hand the
        // answerer a fresh countdown.
        if (state.Open.Window.HasStarted)
            throw Err("ALREADY_OPEN", "the question's clock already started");

        var clock = RoundRules.VeDichClockSeconds(state.Rules, state.Open.Question.Value);
        AnswerWindow window;
        if (clock is null)
        {
            window = state.Open.Window with { OpenedAt = nowIso, ClosesAt = null, Locked = false };
        }
        else
        {
            window = state.Open.Window with
            {
                OpenedAt = nowIso,
                Seconds = clock.Value,
                ClosesAt = null,
                Locked = false
            };
        }

        return state with { Open = state.Open with { Window = window } };
    }

    public static VeDichState CloseCurrentAnswer(VeDichState state, string nowIso)
    {
        if (state.Open is null) throw Err("NOTHING_OPEN", "no question is open");
        if (state.Phase != 2)
            throw Err("WRONG_PHASE", "the buzz window only exists in Về đích Riêng (phase 2)");
        if (state.Open.Window.Mode != AnswerMode.Oral)
            throw Err("ALREADY_OPEN", "the buzz window already happened");
        // L5: the buzz window may only open once the question's clock has run out —
        // no early buzz and no buzz before the clock was ever started.
        if (!state.Open.Window.HasStarted)
            throw Err("CLOCK_NOT_STARTED", "the question's clock has not started yet");
        if (state.Open.Window.IsOpen(nowIso))
            throw Err("CLOCK_STILL_RUNNING", "the question's clock is still running");

        return state with
        {
            Open = state.Open with
            {
                Window = state.Open.Window.ReopenAsBuzz(
                    state.Open.Answerer, state.Rules.BuzzWindowS, nowIso)
            }
        };
    }

    public static int BuzzWindowSeconds(VeDichState state)
    {
        if (state.Open?.Window.Seconds is { } seconds) return seconds;
        return state.Rules.BuzzWindowS;
    }

    public static bool IsBuzzOpen(VeDichState state, string nowIso)
    {
        if (state.Open is null) return false;
        if (state.Open.Window.Mode != AnswerMode.Buzz) return false;
        return state.Open.Window.IsOpen(nowIso);
    }

    public static VeDichState Buzz(VeDichState state, string playerId, string nowIso)
    {
        if (state.Open is null) throw Err("NOTHING_OPEN", "no question is open");
        if (state.Phase != 2) throw Err("WRONG_PHASE", "buzzing only exists in Phase 2");
        if (state.Open.Window.Mode != AnswerMode.Buzz)
            throw Err("ALREADY_OPEN", "the buzz window is not open");
        if (!state.Open.Window.IsOpen(nowIso))
            throw Err("WINDOW_CLOSED", "the buzz window has closed");
        if (state.Open.Window.Buzzer is not null)
            throw Err("ALREADY_OPEN", "someone already buzzed first");
        if (!EligibleForBuzz(state.Open.Window, playerId))
            throw Err("NOT_YOUR_TURN", "this question is not yours to buzz");

        return state with
        {
            Open = state.Open with { Window = state.Open.Window.Buzz(playerId, nowIso) }
        };
    }

    /// <summary>Grades one seat of the open question (phase 2). The points land at the press:
    /// the engine books the payout the question now owes, minus the payout the previous
    /// verdict(s) already booked — so pressing ĐÚNG, then SAI, then ĐÚNG again leaves the
    /// score where a single correct press would. Phase 1 keeps its fact-only grading.
    /// </summary>
    public static VeDichState Judge(
        VeDichState state, string playerId, bool correct, RoundRules.VeDichRules rules)
    {
        if (state.Phase != 2)
            throw Err("WRONG_PHASE", "phase 1 grades each seat with a fact, not with the engine score");
        var open = state.Open ?? throw Err("NOTHING_OPEN", "no question is open");
        var seats = GradeableSeats(open);
        if (!seats.Contains(playerId))
            throw Err("NOT_YOUR_TURN", $"{playerId} is not a seat this question scores");

        var before = Payout(open, rules);
        var verdicts = new Dictionary<string, bool>(open.Verdicts) { [playerId] = correct };
        var after = Payout(open with { Verdicts = verdicts }, rules);

        var players = state.Players
            .Select(p => p with { Score = p.Score + PointsDelta(before, after, p.Id) })
            .ToList();

        return state with
        {
            Players = players,
            Open = open with { Verdicts = verdicts }
        };
    }

    private static int PointsDelta(List<SeatPayout> before, List<SeatPayout> after, string seatId)
    {
        var was = before.Where(s => s.Id == seatId).Sum(s => s.Points);
        var now = after.Where(s => s.Id == seatId).Sum(s => s.Points);
        return now - was;
    }

    /// <summary>What the question owes right now, seat by seat. A solo question pays its
    /// answerer and — once somebody buzzes — the buzzer; a duel pays two seats from one
    /// verdict on the buzzer, and pays both the nobody-buzzed row when nobody presses.
    /// A seat with no verdict yet is absent: it owes nothing until it is graded.</summary>
    public static List<SeatPayout> Payout(OpenQuestion open, RoundRules.VeDichRules rules)
    {
        var faceValue = open.Question.Value;
        var partner = PartnerOf(open);
        if (partner is not null)
        {
            // Nothing is owed before the race settles: a buzz decides the payout (graded on
            // the buzzer), and the clock's nobody-buzzed row is NobodyBuzzed's job.
            var buzzer = open.Window.Buzzer;
            // Nothing is owed until the buzzer has a verdict: the race is decided by the
            // press, and an unbuzzed duel by the clock (NobodyBuzzed).
            if (buzzer is null || !open.Verdicts.ContainsKey(buzzer)) return [];
            var correct = open.Verdicts[buzzer];
            var payout = Scoring.VeDichScoring.Assign(faceValue, correct, rules.Assign);
            var other = buzzer == open.Answerer ? partner : open.Answerer;
            return [new SeatPayout(buzzer, payout.Buzzer, correct),
                    new SeatPayout(other, payout.Partner, false)];
        }

        var seats = new List<SeatPayout>();
        if (open.Answerer.Length > 0 && open.Verdicts.TryGetValue(open.Answerer, out var answererOk))
        {
            seats.Add(new SeatPayout(open.Answerer,
                Scoring.VeDichScoring.Points(faceValue, answererOk, rules, open.Power == PowerKind.STAR),
                answererOk));
        }
        if (open.Window.Buzzer is { } buzzerId && buzzerId != open.Answerer
            && open.Verdicts.TryGetValue(buzzerId, out var buzzerOk))
        {
            seats.Add(new SeatPayout(buzzerId,
                Scoring.VeDichScoring.Points(faceValue, buzzerOk, rules), buzzerOk));
        }
        return seats;
    }

    /// <summary>The seats one press pays: the graded seat, and — in a duel — the partner that
    /// verdict carries. Every other seat keeps the row it already holds, so a second press
    /// can never overwrite a grade (or an adjustment) the operator did not touch.</summary>
    public static List<SeatPayout> PaidBy(
        OpenQuestion open, string pressed, RoundRules.VeDichRules rules)
    {
        var payout = Payout(open, rules);
        if (PartnerOf(open) is null) return [.. payout.Where(seat => seat.Id == pressed)];
        return payout;
    }

    /// <summary>The row a duel nobody answered pays (both seats at the nobody-buzzed rate).
    /// It belongs to the settling step, never to a verdict press: there is no seat to grade.</summary>
    public static List<SeatPayout> NobodyBuzzed(OpenQuestion open, RoundRules.VeDichRules rules)
    {
        var partner = PartnerOf(open) ?? throw Err("WRONG_MODE", "this question is not a duel");
        var both = Scoring.VeDichScoring.Assign(open.Question.Value, null, rules.Assign);
        return [new SeatPayout(open.Answerer, both.Buzzer, false),
                new SeatPayout(partner, both.Partner, false)];
    }

    /// <summary>The seats a verdict press may grade, in the order the question pays them.
    /// A duel is graded through its buzz alone: before anybody presses there is no seat to
    /// grade, because the engine settles the race by the clock, not by a verdict.</summary>
    public static IReadOnlyList<string> GradeableSeats(OpenQuestion open)
    {
        if (PartnerOf(open) is not null)
            return open.Window.Buzzer is { } buzzer ? [buzzer] : [];
        var seats = new List<string>();
        if (open.Answerer.Length > 0) seats.Add(open.Answerer);
        if (open.Window.Buzzer is { } other && !seats.Contains(other)) seats.Add(other);
        return seats;
    }

    private static string? PartnerOf(OpenQuestion open)
        => open.Window.Eligibility == AnswerEligibility.Pair ? open.Window.PairB : null;

    private static List<VeDichQuestion> MarkPlayed(
        IReadOnlyList<VeDichQuestion> played, VeDichQuestion question)
        => played.Any(q => q.Id == question.Id) ? played.ToList() : [.. played, question];

    /// <summary>A duel that nobody answers settles itself: the question clock running out pays
    /// the nobody-buzzed row and takes the question off the board. The engine runs this before
    /// every phase-2 action instead of waiting for a push the clock does not send.</summary>
    public static VeDichState SettleExpiredDuel(VeDichState state, string nowIso, out bool settled)
    {
        settled = false;
        if (state.Phase != 2) return state;
        if (state.Open is not { } open) return state;
        if (!SettleableDuel(open, nowIso)) return state;

        var payout = NobodyBuzzed(open, state.Rules);
        var players = state.Players
            .Select(p => p with { Score = p.Score + payout.Where(s => s.Id == p.Id).Sum(s => s.Points) })
            .ToList();
        settled = true;
        return CloseQuestion(state with { Players = players }, nowIso);
    }

    public static VeDichState AdvanceTurn(VeDichState state)
    {
        if (state.Open is not null) throw Err("ALREADY_OPEN", "finish the open question first");
        return state with
        {
            // "Hết lượt" ends the turn without naming the next one: the console
            // designates who plays next by clicking their card (SetTurn).
            SelectedPlayerId = null,
            // Unplayed picks go back to the pool so a later turn can play them.
            // Played questions are absent from PendingPicks and stay off the board.
            Remaining = state.Remaining.Concat(state.PendingPicks).ToList(),
            PendingPicks = [],
            TurnQuestions = [],
            Players = state.Players.Select(p => p with { Powers = p.Powers.ResetForTurn() }).ToList(),
            TurnPicked = 0,
            PicksConfirmed = false
        };
    }

    public static VeDichState SetTurn(VeDichState state, string playerId)
    {
        if (state.Phase != 2) throw Err("WRONG_PHASE", "setTurn only applies in phase 2");
        if (state.Open is not null) throw Err("ALREADY_OPEN", "finish the open question first");

        if (!state.Players.Any(p => p.Id == playerId))
            throw Err("INVALID_PLAYER", $"{playerId} is not playing this round");
        // Re-selecting the designated player keeps their turn exactly as it is —
        // the pick batch on screen must survive a stray click on the same card.
        if (state.SelectedPlayerId == playerId) return state;

        return state with
        {
            SelectedPlayerId = playerId,
            Remaining = state.Remaining.Concat(state.PendingPicks).ToList(),
            PendingPicks = [],
            TurnQuestions = [],
            Players = state.Players.Select(p => p with { Powers = p.Powers.ResetForTurn() }).ToList(),
            TurnPicked = 0,
            PicksConfirmed = false
        };
    }

    private static bool Swappable(OpenQuestion open)
        => !open.Revealed && !open.Window.HasStarted && open.Window.Buzzer is null;

    /// <summary>A duel nobody answered whose question clock has run out: the engine pays the
    /// nobody-buzzed row and takes the question off the board before the next action.</summary>
    private static bool SettleableDuel(OpenQuestion open, string nowIso)
        => PartnerOf(open) is not null
            && open.Window.Buzzer is null
            && open.Window.HasStarted
            && !open.Window.IsOpen(nowIso);

    private static bool EligibleForBuzz(AnswerWindow window, string playerId)
    {
        if (window.Eligibility == AnswerEligibility.Others) return window.TurnPlayerId != playerId;
        if (window.Eligibility == AnswerEligibility.Pair)
            return window.PairA == playerId || window.PairB == playerId;
        return false;
    }

    public static bool CanBuzz(VeDichState state, string playerId, string nowIso)
    {
        if (state.Phase != 2) return false;
        if (state.Open is not { } open) return false;
        if (open.Window.Mode != AnswerMode.Buzz) return false;
        if (open.Window.Buzzer is not null) return false;
        if (!open.Window.IsOpen(nowIso)) return false;
        return EligibleForBuzz(open.Window, playerId);
    }

    public static bool CanAnswer(VeDichState state, string playerId)
    {
        if (state.Open is not { } open) return false;
        if (open.Window.Mode != AnswerMode.Typed) return false;
        if (!open.Window.HasStarted) return false;
        if (open.Window.Locked) return false;

        if (open.Window.Eligibility == AnswerEligibility.Everyone) return true;
        if (open.Window.Eligibility == AnswerEligibility.CurrentTurn)
            return open.Window.TurnPlayerId == playerId;
        if (open.Window.Eligibility == AnswerEligibility.Pair)
            return open.Window.PairA == playerId || open.Window.PairB == playerId;
        return false;
    }

    public static VeDichCapabilities Capabilities(VeDichState state, string nowIso)
    {
        var open = state.Open;
        var turnPlayer = TurnPlayer(state);

        var swappable = open is not null && Swappable(open);
        var powers = turnPlayer?.Powers;

        // The three guards a close has to pass in phase 2 read as one: the answer is closed,
        // the race — if there is one — is no longer racing, and every seat it scores is graded.
        var closeSettled = open is not null
            && open.Revealed
            && open.Window.HasStarted
            && open.Window.Mode != AnswerMode.Oral
            && (PartnerOf(open) is null
                || open.Window.Buzzer is not null
                || !open.Window.IsOpen(nowIso))
            && GradeableSeats(open).All(open.Verdicts.ContainsKey);

        return new VeDichCapabilities
        {
            CanOpenQuestion = open is null,
            CanSwitchQuestion = swappable,
            CanReveal = open is not null && !open.Revealed,
            CanStartClock = open is not null
                && open.Revealed && !open.Window.Locked && !open.Window.HasStarted,
            // Opening the buzz window is a state, not a clock reading: the console can
            // press it as soon as the question's clock exists, and the clock-out guard
            // that the button must respect is the countdown the console is already
            // ticking (§7.4: no early buzz). The engine still refuses CLOCK_STILL_RUNNING.
            CanOpenBuzz = state.Phase == 2
                && open is not null
                && open.Window.Mode == AnswerMode.Oral
                && open.Window.HasStarted
                && !open.Window.Locked,
            CanCloseQuestion = closeSettled,
            CanResolve = open is not null
                && !(state.Phase == 2 && open.Window.Mode == AnswerMode.Oral)
                && (PartnerOf(open) is null
                    || open.Window.Buzzer is not null
                    || (open.Window.HasStarted && !open.Window.IsOpen(nowIso))),
            CanStorePower = state.Phase == 2
                && open is null
                && state.PendingPicks.Count > 0
                && powers is not null
                && powers.Available.Count > 0
                && !powers.UsedThisTurn
                && powers.Staged is null,
            CanUnstagePower = state.Phase == 2
                && open is null
                && state.PendingPicks.Count > 0
                && powers?.Staged is not null,
            // "Hết lượt" is the way back to the pick screen: it waits until every one of
            // the turn's questions has left the board (closed by hand, or never picked).
            // An expired duel has "left" the board in the only sense the engine needs —
            // the next action settles it before it runs — so it may end the turn.
            CanEndTurn = state.Phase == 2
                && state.PendingPicks.Count == 0
                && (open is null || SettleableDuel(open, nowIso))
        };
    }
}
