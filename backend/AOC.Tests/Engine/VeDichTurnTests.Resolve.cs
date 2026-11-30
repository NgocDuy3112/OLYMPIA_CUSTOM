using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Scoring;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Engine;

public partial class VeDichTurnTests
{
    [Fact]
    public void Board_AcceptsTheShowsBoard()
    {
        var _ = VeDichTurn.CreateVeDich(Board(), [Player("a", 0)]);
    }

    [Fact]
    public void Board_RefusesWrongCounts()
    {
        var sixByFour = new List<VeDichQuestion>();
        foreach (var value in new[] { 20, 30, 40, 50 })
            sixByFour.AddRange(Cells(value, 6));
        Assert.Equal(24, sixByFour.Count);
        Assert.Equal("BOARD_COMPOSITION", CodeOf(() =>
            VeDichTurn.CreateVeDich(sixByFour, [Player("a", 0)])));
    }

    [Fact]
    public void Board_RefusesUnknownFaceValueAndSaysWhatItGot()
    {
        var odd = Board().Take(19).ToList();
        odd.Add(Cell(60, 1));
        var error = Assert.Throws<VeDichRuleError>(() =>
            VeDichTurn.CreateVeDich(odd, [Player("a", 0)]));
        Assert.Equal("BOARD_COMPOSITION", error.Code);
        Assert.Contains("60×1 (not a face value)", error.Message);
        Assert.Contains("50×3 (want 4)", error.Message);
    }

    [Fact]
    public void Pick1_CurrentPlayerTakesTheQuestion()
    {
        var state = VeDichTurn.CreateVeDich(Pool, [Player("a", 0), Player("b", 0)]);
        var next = VeDichTurn.PickPhase1(state, "a", "30-1");
        Assert.Equal("30-1", next.Open!.Question.Id);
        Assert.DoesNotContain(next.Remaining, q => q.Id == "30-1");
    }

    [Fact]
    public void Pick1_PicksEitherBand()
    {
        var state = VeDichTurn.CreateVeDich(Pool, [Player("a", 0)]);
        var next = VeDichTurn.PickPhase1(state, "a", "20-1");
        Assert.Equal("20-1", next.Open!.Question.Id);
    }

    [Fact]
    public void Pick1_RejectsWrongTurn()
    {
        var state = VeDichTurn.CreateVeDich(Pool, [Player("a", 90), Player("b", 0)]);
        Assert.Equal("NOT_YOUR_TURN", CodeOf(() => VeDichTurn.PickPhase1(state, "b", "50-1")));
    }

    [Fact]
    public void Pick1_RejectsPhase2Mode()
    {
        var state = VeDichTurn.CreateVeDich(Pool, [Player("a", 0)]) with { Phase = 2 };
        Assert.Equal("WRONG_PHASE", CodeOf(() => VeDichTurn.PickPhase1(state, "a", "50-1")));
    }

    [Fact]
    public void Chung_PartitionRule()
    {
        var state = VeDichTurn.CreateVeDich(Pool, [Player("a", 0)]);
        Assert.Equal(6, CountOf(state.Remaining, 20));
        Assert.Equal(6, CountOf(state.Remaining, 30));
        Assert.All(state.Remaining, q => Assert.True(q.Value is 20 or 30));
        Assert.Equal(4, CountOf(state.Deferred!, 40));
        Assert.Equal(4, CountOf(state.Deferred!, 50));
    }

    [Fact]
    public void Chung_4050NeverOpenInPhase1()
    {
        var state = VeDichTurn.CreateVeDich(Pool, [Player("a", 0)]);
        Assert.Equal("INVALID_QUESTION", CodeOf(() => VeDichTurn.PickPhase1(state, "a", "50-1")));
        Assert.Equal("INVALID_QUESTION", CodeOf(() => VeDichTurn.PickPhase1(state, "a", "40-1")));
    }

    [Fact]
    public void SummitPool_DeferredPlusUnplayedChung()
    {
        var state = VeDichTurn.BeginPhase2(VeDichTurn.CreateVeDich(Pool, [Player("a", 0)]));
        Assert.Equal(Pool.Count, state.Remaining.Count);
        Assert.Equal(4, CountOf(state.Remaining, 40));
        Assert.Equal(4, CountOf(state.Remaining, 50));
        Assert.Empty(state.Deferred!);
    }

    [Fact]
    public void Phase1_GradingIsAFactNotAnEngineScore()
    {
        // Phase 1 questions are answered by everyone at once, so there is no single
        // answerer to book: the console grades each seat with a fact and the answers
        // table owns the points. The engine only takes the question off the board.
        var state = VeDichTurn.CreateVeDich(Pool, [Player("a", 0)]);
        var opened = VeDichTurn.PickPhase1(state, "a", "30-1");

        var after = Resolve(opened, true, null, Now);

        Assert.Equal(0, after.Players[0].Score);
        Assert.Null(after.Open);
        Assert.Contains(after.Played, q => q.Id == "30-1");
    }

    [Fact]
    public void Reveal_ShowsTheQuestionAndNeverStartsTheBell()
    {
        var s = TwoUp();
        var a = s.Players[0].Id;
        var b = s.Players[1].Id;
        var opened = VeDichTurn.OpenPhase2Question(
            VeDichTurn.DeclarePower(s, a, PowerKind.ASSIGN, b), "40-1", Now);

        Assert.False(opened.Open!.Revealed);
        Assert.Null(opened.Open!.Window.OpenedAt);

        // §7.4: revealing only shows the question. The bell opens on "Đếm giờ".
        var revealed = VeDichTurn.RevealQuestion(opened, Now);
        Assert.True(revealed.Open!.Revealed);
        Assert.Null(revealed.Open!.Window.OpenedAt);
        Assert.False(VeDichTurn.CanBuzz(revealed, a, Now));
        Assert.False(VeDichTurn.CanBuzz(revealed, b, Now));
        Assert.True(VeDichTurn.Capabilities(revealed, Now).CanStartClock);

        var racing = VeDichTurn.StartClock(revealed, Now);
        Assert.Equal(Now, racing.Open!.Window.OpenedAt);
        Assert.True(VeDichTurn.CanBuzz(racing, a, Now));
        Assert.True(VeDichTurn.CanBuzz(racing, b, Now));
    }

    [Fact]
    public void Phase2_RefusesAQuestionAlreadyPlayedInPhase1()
    {
        var state = VeDichTurn.CreateVeDich(Pool, [Player("a", 0)]);
        var played = VeDichTurn.PickPhase1(state, "a", "20-1");
        var resolved = Resolve(played, true, null, Now);
        var ended = VeDichTurn.BeginPhase2(VeDichTurn.AdvanceTurn(resolved));

        Assert.DoesNotContain(ended.Remaining, q => q.Id == "20-1");
        Assert.Equal("INVALID_QUESTION", CodeOf(() =>
            VeDichTurn.PickPhase2(Designate(ended, ended.Players[0].Id), ended.Players[0].Id, ["20-1"])));
    }

    [Fact]
    public void Phase2_TakesUpToThreeDistinctPicksAndReplacesTheSet()
    {
        var state = Designate(
            VeDichTurn.BeginPhase2(VeDichTurn.CreateVeDich(Pool, OrderedPlayers)), "c");

        Assert.Equal("NO_ERROR", CodeOf(() =>
            VeDichTurn.PickPhase2(state, "c", ["50-1", "40-1"])));
        Assert.Equal("INVALID_QUESTION", CodeOf(() =>
            VeDichTurn.PickPhase2(state, "c", ["50-1", "40-1", "30-1", "20-1"])));
        Assert.Equal("INVALID_QUESTION", CodeOf(() =>
            VeDichTurn.PickPhase2(state, "c", ["50-1", "50-1", "40-1"])));
        Assert.Equal("NO_ERROR", CodeOf(() =>
            VeDichTurn.PickPhase2(state, "c", ["50-1", "40-1", "30-1"])));

        var swapped = VeDichTurn.PickPhase2(
            VeDichTurn.PickPhase2(state, "c", ["50-1", "40-1"]), "c", ["50-1", "30-1"]);
        Assert.Equal(new[] { "50-1", "30-1" }, swapped.PendingPicks.Select(q => q.Id).ToList());
        Assert.Contains(swapped.Remaining, q => q.Id == "40-1");
    }

    [Fact]
    public void ConfirmPicks_MarksTheBatchAndResetsOnRepickOrTurnChange()
    {
        var picked = Picked3();
        Assert.False(picked.PicksConfirmed);

        var confirmed = VeDichTurn.ConfirmPicks(picked);
        Assert.True(confirmed.PicksConfirmed);

        Assert.Equal("NOTHING_PICKED", CodeOf(() =>
            VeDichTurn.ConfirmPicks(VeDichTurn.CreateVeDich(Pool, OrderedPlayers))));
        Assert.Equal("NOTHING_PICKED", CodeOf(() =>
            VeDichTurn.ConfirmPicks(VeDichTurn.BeginPhase2(VeDichTurn.CreateVeDich(Pool, OrderedPlayers)))));
        Assert.Equal("ALREADY_OPEN", CodeOf(() =>
            VeDichTurn.ConfirmPicks(StageOpen(picked, "c", PowerKind.STAR))));

        Assert.False(VeDichTurn.PickPhase2(confirmed, "c", ["50-1", "40-1"]).PicksConfirmed);
        Assert.False(VeDichTurn.AdvanceTurn(confirmed).PicksConfirmed);
        Assert.False(VeDichTurn.SetTurn(confirmed, "a").PicksConfirmed);
    }

    [Fact]
    public void ConfirmPicks_ClosesTheChungBoardWithoutOpeningAnything()
    {
        var s = Phase1("a", "b");
        var ids = s.Remaining.Where(q => q.Value == 20).Take(2).Select(q => q.Id).ToList();

        var picked = VeDichTurn.PickRound(s, ids);
        Assert.False(picked.PicksConfirmed);
        Assert.Equal(ids.Count, picked.PendingPicks.Count);

        var confirmed = VeDichTurn.ConfirmPicks(picked);
        Assert.True(confirmed.PicksConfirmed);
        Assert.Null(confirmed.Open);
        Assert.Equal(1, confirmed.Phase);
        Assert.Equal(ids, confirmed.PendingPicks.Select(q => q.Id).ToList());

        var repicked = VeDichTurn.PickRound(confirmed, [ids[0]]);
        Assert.False(repicked.PicksConfirmed);

        var cleared = VeDichTurn.ClearPicks(confirmed);
        Assert.False(cleared.PicksConfirmed);
        Assert.Empty(cleared.PendingPicks);
    }

    [Fact]
    public void Phase2_BuzzWindowOpensAfterCurrentAnswer()
    {
        var state = Picked3();
        state = VeDichTurn.OpenPhase2Question(state, "50-1");
        state = ClockRanOut(state);
        Assert.Equal(AnswerMode.Buzz, state.Open!.Window.Mode);
    }

    [Fact]
    public void Phase2_FastestBuzzerAnswers()
    {
        var state = Picked3();
        state = ClockRanOut(VeDichTurn.OpenPhase2Question(state, "50-1"));
        state = VeDichTurn.Buzz(state, "a", Now);
        Assert.Equal("a", state.Open!.Window.Buzzer);
        Assert.Equal("ALREADY_OPEN", CodeOf(() => VeDichTurn.Buzz(state, "b", Now)));
    }

    [Fact]
    public void Phase2_CurrentPlayerCannotBuzzOwnQuestion()
    {
        var state = Picked3();
        state = ClockRanOut(VeDichTurn.OpenPhase2Question(state, "50-1"));
        Assert.Equal("NOT_YOUR_TURN", CodeOf(() => VeDichTurn.Buzz(state, "c", Now)));
    }

    [Fact]
    public void Phase2_CannotCloseAQuestionNobodySawOrClocked()
    {
        var state = Picked3();
        state = VeDichTurn.OpenPhase2Question(state, "50-1");
        Assert.Equal("NOT_REVEALED", CodeOf(() => VeDichTurn.CloseQuestion(state, Now)));
    }

    [Fact]
    public void Phase2_BothCorrectPayFaceValue()
    {
        var state = Picked3();
        state = VeDichTurn.Buzz(
            ClockRanOut(VeDichTurn.OpenPhase2Question(state, "50-1")), "a", Now);
        state = Resolve(state, true, true, Now);
        Assert.Equal(60, state.Players.First(p => p.Id == "c").Score);
        Assert.Equal(90, state.Players.First(p => p.Id == "a").Score);
    }

    [Fact]
    public void Phase2_CurrentWrongBuzzerRight()
    {
        var state = Picked3();
        state = VeDichTurn.Buzz(
            ClockRanOut(VeDichTurn.OpenPhase2Question(state, "50-1")), "a", Now);
        state = Resolve(state, false, true, Now);
        Assert.Equal(-15, state.Players.First(p => p.Id == "c").Score);
        Assert.Equal(90, state.Players.First(p => p.Id == "a").Score);
    }

    [Fact]
    public void Phase2_EverySeatTheQuestionScoresMustBeGradedBeforeItCloses()
    {
        // A recorded buzzer is a graded seat: the close refuses until it holds a verdict.
        var withBuzz = Picked3();
        var buzzing = VeDichTurn.Buzz(
            ClockRanOut(VeDichTurn.OpenPhase2Question(withBuzz, "50-1")), "a", Now);
        var answererOnly = VeDichTurn.Judge(buzzing, "c", true, buzzing.Rules);
        Assert.Equal("UNJUDGED", CodeOf(() => VeDichTurn.CloseQuestion(answererOnly, At(600))));

        // A seat nobody's buzz named is not gradeable at all.
        var noBuzz = ClockRanOut(VeDichTurn.OpenPhase2Question(Picked3(), "50-1"));
        Assert.Equal("NOT_YOUR_TURN", CodeOf(() =>
            VeDichTurn.Judge(noBuzz, "a", true, noBuzz.Rules)));
    }

    [Fact]
    public void Phase2_NoDeclarationMidQuestion()
    {
        var state = Picked3();
        state = VeDichTurn.OpenPhase2Question(state, "50-1");
        state = ClockRanOut(state);
        state = VeDichTurn.Buzz(state, "a", Now);
        Assert.Equal("ALREADY_OPEN", CodeOf(() => VeDichTurn.DeclarePower(state, "a", PowerKind.STAR)));
        Assert.Equal("ALREADY_OPEN", CodeOf(() => VeDichTurn.DeclarePower(state, "c", PowerKind.STAR)));
    }

    [Fact]
    public void Phase2_SwitchingTheDuelQuestionRereadsItsBucketClock()
    {
        var s = TwoUp();
        var a = s.Players[0].Id;
        var b = s.Players[1].Id;

        var racing = VeDichTurn.OpenPhase2Question(
            VeDichTurn.DeclarePower(s, a, PowerKind.ASSIGN, b), "50-1", Now);
        Assert.Equal(45, VeDichTurn.BuzzWindowSeconds(racing));

        var swapped = VeDichTurn.SwitchPhase2Question(racing, "30-1");

        // §7.4: the race runs on the clock of the question on stage — 30 points is 20 s,
        // not the 45 s the question that just left would have raced for.
        Assert.Equal(20, VeDichTurn.BuzzWindowSeconds(swapped));
        Assert.Equal(AnswerMode.Buzz, swapped.Open!.Window.Mode);
        Assert.Equal(AnswerEligibility.Pair, swapped.Open!.Window.Eligibility);
        Assert.Equal(a, swapped.Open!.Window.PairA);
        Assert.Equal(b, swapped.Open!.Window.PairB);
        Assert.Null(swapped.Open!.Window.OpenedAt);
        Assert.Null(swapped.Open!.Window.Buzzer);
        Assert.Equal(PowerKind.ASSIGN, swapped.Open!.Power);

        // The swapped race still has to be clocked in: the bell opens on "Đếm giờ".
        var revealed = VeDichTurn.RevealQuestion(swapped, At(0));
        Assert.False(VeDichTurn.IsBuzzOpen(revealed, At(1)));

        var running = VeDichTurn.StartClock(revealed, At(0));
        Assert.True(VeDichTurn.IsBuzzOpen(running, At(19)));
        Assert.False(VeDichTurn.IsBuzzOpen(running, At(21)));
        Assert.Equal("WINDOW_CLOSED", CodeOf(() => VeDichTurn.Buzz(running, b, At(21))));
    }

    [Fact]
    public void Phase2_SwitchingAnOralQuestionLeavesTheClockToStartClock()
    {
        var (state, _) = RiengOpen();
        var opened = VeDichTurn.OpenPhase2Question(state, "40-1");
        Assert.Null(opened.Open!.Window.Seconds);

        var swapped = VeDichTurn.SwitchPhase2Question(opened, "30-1");
        Assert.Equal("30-1", swapped.Open!.Question.Id);
        Assert.Null(swapped.Open!.Window.Seconds);

        // StartClock reads the question that is open when the console presses it, so the
        // oral turn never carries a stale clock — the safe path stays safe.
        var clocked = VeDichTurn.StartClock(VeDichTurn.RevealQuestion(swapped, Now), Now);
        Assert.Equal(20, clocked.Open!.Window.Seconds);
        Assert.True(clocked.Open!.Window.IsOpen(At(19)));
        Assert.False(clocked.Open!.Window.IsOpen(At(21)));
    }

    [Fact]
    public void Phase2_SwitchRefusalsStay()
    {
        var s = TwoUp();

        Assert.Equal("WRONG_PHASE", CodeOf(() => VeDichTurn.SwitchPhase2Question(
            VeDichTurn.CreateVeDich(Pool, [Player("a", 0), Player("b", 0)]), "20-1")));
        Assert.Equal("NOTHING_OPEN", CodeOf(() => VeDichTurn.SwitchPhase2Question(s, "40-1")));

        var opened = VeDichTurn.OpenPhase2Question(s, "40-1");
        Assert.Same(opened, VeDichTurn.SwitchPhase2Question(opened, "40-1"));

        var revealed = VeDichTurn.RevealQuestion(opened, Now);
        Assert.Equal("ALREADY_OPEN", CodeOf(() => VeDichTurn.SwitchPhase2Question(revealed, "30-1")));

        var buzzed = VeDichTurn.Buzz(Buzzing(), "a", Now);
        Assert.Equal("ALREADY_OPEN", CodeOf(() => VeDichTurn.SwitchPhase2Question(buzzed, "30-1")));
    }

    [Fact]
    public void Phase2_AdvanceTurnClearsPendingPicks()
    {
        var state = Picked3();
        state = Resolve(ClockRanOut(VeDichTurn.OpenPhase2Question(state, "50-1")), true, null, Now);
        var next = VeDichTurn.AdvanceTurn(state);
        Assert.Null(next.SelectedPlayerId);
        Assert.Empty(next.PendingPicks);
    }

    [Fact]
    public void Phase2_SetTurnMovesToThePickedPlayerAndGivesBackTheirPicks()
    {
        var s = Picked3();
        Assert.Equal("c", VeDichTurn.CurrentPlayer(s).Id);

        var next = VeDichTurn.SetTurn(s, "a");
        Assert.Equal("a", VeDichTurn.CurrentPlayer(next).Id);
        Assert.Empty(next.PendingPicks);
        Assert.Contains(next.Remaining, q => q.Id == "50-1");
        Assert.Contains(next.Remaining, q => q.Id == "40-1");
        Assert.Contains(next.Remaining, q => q.Id == "30-1");

        Assert.Equal(next.PendingPicks, VeDichTurn.SetTurn(next, "a").PendingPicks);
    }

    [Fact]
    public void Phase2_SetTurnRecordsTheSeatEvenWhenItIsAlreadyTheCurrentOne()
    {
        var s = VeDichTurn.BeginPhase2(VeDichTurn.CreateVeDich(Pool, [Player("a", 0), Player("b", 0)]));
        Assert.Null(s.SelectedPlayerId);

        var chosen = VeDichTurn.SetTurn(s, s.Players[0].Id);

        Assert.Equal(s.Players[0].Id, chosen.SelectedPlayerId);
        // Clicking the same card again must not throw the turn away.
        Assert.Equal(chosen, VeDichTurn.SetTurn(chosen, s.Players[0].Id));
    }

    [Fact]
    public void Phase2_SetTurnDropsTheLeavingPlayersStagedPower()
    {
        var s = VeDichTurn.DeclarePower(Picked3(), "c", PowerKind.STAR);
        Assert.NotNull(s.Players.First(p => p.Id == "c").Powers.Staged);

        var next = VeDichTurn.SetTurn(s, "a");
        Assert.Null(next.Players.First(p => p.Id == "c").Powers.Staged);
        Assert.False(next.Players.First(p => p.Id == "c").Powers.UsedThisTurn);
    }

    [Fact]
    public void Phase2_TurnPickedRemembersTheBatchWhileQuestionsOpen()
    {
        var s = Picked3();
        Assert.Equal(3, s.TurnPicked);

        var opened = VeDichTurn.OpenPhase2Question(s, "50-1");
        Assert.Equal(2, opened.PendingPicks.Count);
        Assert.Equal(3, opened.TurnPicked);

        Assert.Equal(0, VeDichTurn.SetTurn(s, "a").TurnPicked);
        var settled = Resolve(ClockRanOut(opened), true, null, Now);
        Assert.Equal(0, VeDichTurn.AdvanceTurn(settled).TurnPicked);
    }

    [Fact]
    public void Phase2_SetTurnRefusals()
    {
        var open = VeDichTurn.OpenPhase2Question(Picked3(), "50-1");
        Assert.Equal("ALREADY_OPEN", CodeOf(() => VeDichTurn.SetTurn(open, "a")));

        Assert.Equal("INVALID_PLAYER", CodeOf(() => VeDichTurn.SetTurn(Picked3(), "stranger")));

        var chung = VeDichTurn.PickPhase1(
            VeDichTurn.CreateVeDich(Pool, [Player("a", 0), Player("b", 0)]), "a", "30-1");
        Assert.Equal("WRONG_PHASE", CodeOf(() => VeDichTurn.SetTurn(chung, "b")));
    }

    [Fact]
    public void PickRound_TakesOneQuestionPerPlayerAndOpensNothing()
    {
        var s = Phase1("a", "b");
        var before = s.Remaining.Count;
        var ids = s.Remaining.Where(q => q.Value == 20 || q.Value == 30).Take(2).Select(q => q.Id).ToList();

        var picked = VeDichTurn.PickRound(s, ids);

        Assert.Equal(2, picked.PendingPicks.Count);
        Assert.Null(picked.Open);
        Assert.Equal(before - 2, picked.Remaining.Count);
    }

    [Fact]
    public void PickRound_TakesAtMostOnePerPlayerAndReplacesTheSet()
    {
        var s = Phase1("a", "b");
        var twenty = s.Remaining.First(q => q.Value == 20).Id;
        var forty = Cell(40, 99);
        var withForty = s with { Remaining = [.. s.Remaining, forty] };

        Assert.Equal("NO_ERROR", CodeOf(() => VeDichTurn.PickRound(s, [twenty])));
        var three = s.Remaining.Where(q => q.Value == 20 || q.Value == 30)
            .Take(3).Select(q => q.Id).ToList();
        Assert.Equal("WRONG_COUNT", CodeOf(() => VeDichTurn.PickRound(s, three)));
        Assert.Equal("INVALID_QUESTION", CodeOf(() => VeDichTurn.PickRound(s, [twenty, twenty])));
        Assert.Equal("INVALID_QUESTION", CodeOf(() => VeDichTurn.PickRound(withForty, [twenty, forty.Id])));

        var other = s.Remaining.First(q => q.Value == 20 && q.Id != twenty).Id;
        var second = VeDichTurn.PickRound(VeDichTurn.PickRound(s, [twenty]), [other]);
        Assert.Equal(new[] { other }, second.PendingPicks.Select(q => q.Id).ToList());
        Assert.Contains(second.Remaining, q => q.Id == twenty);
    }

    [Fact]
    public void NextQuestion_PlaysThePicksOneAtATimeThenClosesTheSet()
    {
        var s = Phase1("a", "b");
        var ids = s.Remaining.Where(q => q.Value == 20).Take(2).Select(q => q.Id).ToList();
        s = VeDichTurn.ConfirmPicks(VeDichTurn.PickRound(s, ids));

        var first = VeDichTurn.NextQuestion(s);
        Assert.Equal(ids[0], first.Open!.Question.Id);
        Assert.Equal("", first.Open!.Answerer);
        Assert.False(first.Open!.Revealed);
        Assert.Null(first.Open!.Window.OpenedAt);
        Assert.Single(first.PendingPicks);

        var second = VeDichTurn.NextQuestion(VeDichTurn.CloseQuestion(
            VeDichTurn.StartClock(VeDichTurn.RevealQuestion(first, Now), Now)));
        Assert.Equal(ids[1], second.Open!.Question.Id);
        Assert.Empty(second.PendingPicks);

        // An open question must be closed before the strip advances.
        Assert.Equal("ALREADY_OPEN", CodeOf(() => VeDichTurn.NextQuestion(second)));

        var closed = VeDichTurn.CloseQuestion(
            VeDichTurn.StartClock(VeDichTurn.RevealQuestion(second, Now), Now));
        Assert.Contains(closed.Played, q => q.Id == ids[1]);
        Assert.Equal("NO_PICKS", CodeOf(() => VeDichTurn.NextQuestion(closed)));
    }

    [Fact]
    public void ClearPicks_ReturnsTheQuestionsToTheBoard()
    {
        var s = Phase1("a", "b");
        var before = s.Remaining.Count;
        var ids = s.Remaining.Where(q => q.Value == 20).Take(2).Select(q => q.Id).ToList();

        var cleared = VeDichTurn.ClearPicks(VeDichTurn.PickRound(s, ids));

        Assert.Empty(cleared.PendingPicks);
        Assert.Equal(before, cleared.Remaining.Count);
    }

    [Fact]
    public void ConfirmPicks_Phase1NeedsOneQuestionPerPlayer()
    {
        var s = Phase1("a", "b");
        var one = s.Remaining.First(q => q.Value == 20).Id;
        Assert.Equal("INVALID_PICKS", CodeOf(() =>
            VeDichTurn.ConfirmPicks(VeDichTurn.PickRound(s, [one]))));

        var two = s.Remaining.Where(q => q.Value == 20).Take(2).Select(q => q.Id).ToList();
        Assert.True(VeDichTurn.ConfirmPicks(VeDichTurn.PickRound(s, two)).PicksConfirmed);
    }

    [Fact]
    public void AdvanceTurn_ReturnsUnplayedPicksToThePool()
    {
        var picked = Picked3();
        picked = Resolve(ClockRanOut(VeDichTurn.OpenPhase2Question(picked, "50-1")), true, null, Now);

        var next = VeDichTurn.AdvanceTurn(picked);

        Assert.Empty(next.PendingPicks);
        Assert.Contains(next.Remaining, q => q.Id == "40-1");
        Assert.Contains(next.Remaining, q => q.Id == "30-1");
        Assert.DoesNotContain(next.Remaining, q => q.Id == "50-1");
    }

    [Fact]
    public void PickPhase2_UsesTheRulePickCount()
    {
        var rules = RuleBatches.VeDich with { PickCount = 2 };
        var state = Designate(
            VeDichTurn.BeginPhase2(VeDichTurn.CreateVeDich(Pool, OrderedPlayers, rules)), "c");

        Assert.Equal("NO_ERROR", CodeOf(() =>
            VeDichTurn.PickPhase2(state, "c", ["50-1", "40-1"])));
        Assert.Equal("INVALID_QUESTION", CodeOf(() =>
            VeDichTurn.PickPhase2(state, "c", ["50-1", "40-1", "30-1"])));
    }

    // ---- Phase 2 after the redesign: a press is the verdict, a close ends the question ----

    [Fact]
    public void Phase2_AVerdictPressBooksThePointsAtOnce()
    {
        var state = VeDichTurn.Buzz(
            ClockRanOut(VeDichTurn.OpenPhase2Question(Picked3(), "50-1")), "a", Now);
        var before = state.Players.First(p => p.Id == "c").Score;
        var points = AOC.Domain.Gameplay.Scoring.VeDichScoring.Points(50, true, state.Rules);

        var judged = VeDichTurn.Judge(state, "c", true, state.Rules);

        // The face value at the oral-correct rate lands on the press, not on the close.
        Assert.Equal(before + points, judged.Players.First(p => p.Id == "c").Score);
        // The question stays open — closing is the operator's own press.
        Assert.NotNull(judged.Open);
        Assert.True(judged.Open!.Verdicts["c"]);
    }

    [Fact]
    public void Phase2_FlippingTheVerdictIsTheNetCorrection()
    {
        var state = VeDichTurn.Buzz(
            ClockRanOut(VeDichTurn.OpenPhase2Question(Picked3(), "50-1")), "a", Now);
        var start = state.Players.First(p => p.Id == "c").Score;
        var points = AOC.Domain.Gameplay.Scoring.VeDichScoring.Points(50, true, state.Rules);

        var right = VeDichTurn.Judge(state, "c", true, state.Rules);
        var wrong = VeDichTurn.Judge(right, "c", false, state.Rules);
        var rightAgain = VeDichTurn.Judge(wrong, "c", true, state.Rules);

        Assert.Equal(start + points, rightAgain.Players.First(p => p.Id == "c").Score);
        Assert.False(wrong.Open!.Verdicts["c"]);
    }

    [Fact]
    public void Phase2_ADuelIsGradedOnItsBuzzerAndPaysBothSeats()
    {
        var s = TwoUp();
        var a = s.Players[0].Id;
        var b = s.Players[1].Id;
        var racing = VeDichTurn.Buzz(StageRacing(s, a, b), b, At(2));

        var payout = AOC.Domain.Gameplay.Scoring.VeDichScoring.Assign(40, true, racing.Rules.Assign);

        var judged = VeDichTurn.Judge(racing, b, true, racing.Rules);

        // The buzzer answers right: it earns the buzzer payout, its partner the
        // partner row — one verdict, two seats.
        Assert.Equal(payout.Buzzer, judged.Players.First(p => p.Id == b).Score);
        Assert.Equal(payout.Partner, judged.Players.First(p => p.Id == a).Score);
    }

    [Fact]
    public void CanEndTurn_WaitsForTheTurnToBePlayedOut()
    {
        var s = Picked3();

        // A question is still waiting to be opened, so the turn is not over.
        Assert.False(VeDichTurn.Capabilities(s, Now).CanEndTurn);

        var opened = VeDichTurn.OpenPhase2Question(s, "50-1");
        Assert.False(VeDichTurn.Capabilities(opened, Now).CanEndTurn);

        var played = Resolve(ClockRanOut(opened), true, null);
        var done = VeDichTurn.AdvanceTurn(played);
        Assert.True(VeDichTurn.Capabilities(done, Now).CanEndTurn);
    }

    [Fact]
    public void CanEndTurn_LetsAnExpiredDuelEndTheTurn()
    {
        // A one-question turn, so nothing but the open duel stands between the turn
        // and its end.
        var s = VeDichTurn.BeginPhase2(VeDichTurn.CreateVeDich(
            Pool, [Player("a", 0), Player("b", 0)]));
        s = VeDichTurn.PickPhase2(Designate(s, "a"), "a", ["40-1"]);
        var racing = StageRacing(s, "a", "b");

        Assert.False(VeDichTurn.Capabilities(racing, At(1)).CanEndTurn);
        // The clock running out settles the duel on the next action, so the turn may end.
        Assert.True(VeDichTurn.Capabilities(racing, At(600)).CanEndTurn);
    }
}
