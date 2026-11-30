using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Modules;

public class VeDichCapabilitiesTests
{
    private const string Now = "2026-01-01T00:00:00.000Z";
    private const string Later = "2026-01-01T00:00:31.000Z";

    private static List<VeDichQuestion> Board() =>
        [.. Cells(20, 6), .. Cells(30, 6), .. Cells(40, 4), .. Cells(50, 4)];

    private static VeDichQuestion Question(string id, int value) => new() { Id = id, Value = value };

    private static List<VeDichQuestion> Cells(int value, int count)
    {
        var list = new List<VeDichQuestion>();
        for (var i = 1; i <= count; i++) list.Add(Question($"{value}-{i}", value));
        return list;
    }

    private static VeDichState Phase2(params (string Id, int Score)[] players)
        => VeDichTurn.BeginPhase2(VeDichTurn.CreateVeDich(
            Board(),
            players.Select(p => new VeDichPlayerState
            {
                Id = p.Id,
                Score = p.Score,
                Powers = PowerSet.Fresh()
            }).ToList()));

    private static VeDichState Phase2Open(string turnPlayerId = "a")
    {
        var state = Phase2(("a", 0), ("b", 0));
        state = VeDichTurn.SetTurn(state, turnPlayerId);
        state = VeDichTurn.PickPhase2(state, turnPlayerId, ["40-1"]);
        return VeDichTurn.OpenPhase2Question(state, "40-1", Now);
    }
    private static VeDichState Revealed()
        => VeDichTurn.RevealQuestion(Phase2Open(), Now);

    private static VeDichState Clocked()
        => VeDichTurn.StartClock(Revealed(), Now);

    private static VeDichState BuzzWindow()
        => VeDichTurn.CloseCurrentAnswer(Clocked(), Later);

    /// <summary>Grades the seats the open question scores, then closes it — the phase-2
    /// flow after the redesign (a press is the verdict, a close takes it off the board).</summary>
    /// <summary>A time past any buzz window the current clock opened.</summary>
    private static readonly string CloseAfterTheBuzzWindow =
        DateTimeOffset.Parse("2026-01-01T00:00:00.000Z").AddMinutes(10).UtcDateTime
            .ToString("yyyy-MM-ddTHH:mm:ss.fffZ");

    private static VeDichState Resolve(VeDichState state, bool answererCorrect, bool? buzzerCorrect, string now)
    {
        // Phase 1 grades with facts, not with the engine score: a played question is
        // simply closed there.
        if (state.Phase == 1)
        {
            var played = state;
            if (played.Open is { Revealed: false }) played = VeDichTurn.RevealQuestion(played, now);
            if (played.Open is { Window.HasStarted: false }) played = VeDichTurn.StartClock(played, now);
            return VeDichTurn.CloseQuestion(played, now);
        }
        var open = state.Open!;
        var closeAt = CloseAfterTheBuzzWindow;
        var next = state;
        if (open.Window.Eligibility == AnswerEligibility.Pair)
        {
            if (open.Window.Buzzer is not { } duelBuzzer)
                return VeDichTurn.SettleExpiredDuel(next, now, out _);
            next = VeDichTurn.Judge(next, duelBuzzer, buzzerCorrect ?? false, next.Rules);
            return VeDichTurn.CloseQuestion(next, closeAt);
        }
        next = VeDichTurn.Judge(next, open.Answerer, answererCorrect, next.Rules);
        if (open.Window.Buzzer is { } buzzer && buzzer != open.Answerer)
            next = VeDichTurn.Judge(next, buzzer, buzzerCorrect ?? false, next.Rules);
        return VeDichTurn.CloseQuestion(next, closeAt);
    }

    private static VeDichState Phase1Open()
    {
        var state = VeDichTurn.CreateVeDich(Board(), [
            new VeDichPlayerState { Id = "a", Score = 0, Powers = PowerSet.Fresh() },
            new VeDichPlayerState { Id = "b", Score = 0, Powers = PowerSet.Fresh() }
        ]);
        state = VeDichTurn.ConfirmPicks(VeDichTurn.PickRound(state, ["20-1", "20-2"]));
        return VeDichTurn.OpenPending(state, "20-1");
    }

    private static VeDichState Picked2(string playerId = "a")
        => VeDichTurn.PickPhase2(
            VeDichTurn.SetTurn(Phase2(("a", 0), ("b", 0)), playerId), playerId, ["40-1"]);

    private static string CodeOf(Action fn)
    {
        try
        {
            fn();
        }
        catch (VeDichRuleError e)
        {
            return e.Code;
        }
        return "NO_ERROR";
    }

    [Fact]
    public void A_question_nobody_opened_yet_can_be_opened()
    {
        var caps = VeDichTurn.Capabilities(Picked2(), Now);

        Assert.True(caps.CanOpenQuestion);
        Assert.False(caps.CanReveal);
        Assert.False(caps.CanStartClock);
        Assert.False(caps.CanResolve);
    }

    [Fact]
    public void A_fresh_question_can_be_swapped_but_not_revealed_by_the_console_yet()
    {
        var caps = VeDichTurn.Capabilities(Phase2Open(), Now);

        Assert.False(caps.CanOpenQuestion);
        Assert.True(caps.CanSwitchQuestion);
        Assert.True(caps.CanReveal);
        Assert.False(caps.CanStartClock);
    }

    [Fact]
    public void A_revealed_question_stops_being_swappable_and_accepts_its_clock()
    {
        var caps = VeDichTurn.Capabilities(Revealed(), Now);

        Assert.False(caps.CanSwitchQuestion);
        Assert.False(caps.CanReveal);
        Assert.True(caps.CanStartClock);
    }

    [Fact]
    public void A_running_clock_leaves_the_buzz_window_pressable_so_the_console_never_goes_stale()
    {
        // The clock running out is a client-side event: no view is pushed when it
        // happens. The capability therefore reports the state (the question's clock
        // exists and the window is still oral), and the console keeps the button
        // inert until its own countdown hits zero. The engine refuses CLOCK_STILL_RUNNING.
        var caps = VeDichTurn.Capabilities(Clocked(), Now);

        Assert.False(caps.CanStartClock);
        Assert.True(caps.CanOpenBuzz);
        Assert.Equal("CLOCK_STILL_RUNNING",
            CodeOf(() => VeDichTurn.CloseCurrentAnswer(Clocked(), Now)));
    }

    [Fact]
    public void A_finished_clock_can_be_closed_into_the_buzz_window()
    {
        var caps = VeDichTurn.Capabilities(Clocked(), Later);

        Assert.True(caps.CanOpenBuzz);
        Assert.Equal(AnswerMode.Buzz, BuzzWindow().Open!.Window.Mode);
    }

    [Fact]
    public void An_open_buzz_window_takes_the_buzz_button_away()
    {
        Assert.False(VeDichTurn.Capabilities(BuzzWindow(), Later).CanOpenBuzz);
    }

    [Fact]
    public void A_power_can_be_stored_only_while_the_turn_has_picks_and_no_open_question()
    {
        var state = Picked2();

        Assert.True(VeDichTurn.Capabilities(state, Now).CanStorePower);
        Assert.False(VeDichTurn.Capabilities(state, Now).CanUnstagePower);

        Assert.False(VeDichTurn.Capabilities(Phase2Open(), Now).CanStorePower);
        Assert.False(VeDichTurn.Capabilities(
            VeDichTurn.PickPhase2(VeDichTurn.SetTurn(Phase2(("a", 0), ("b", 0)), "a"), "a", []), Now).CanStorePower);
    }

    [Fact]
    public void Powers_belong_to_the_designated_player_only()
    {
        // Nobody designated → no power may be staged, whatever the roster order says.
        var undecided = Picked2("b") with { SelectedPlayerId = null };

        Assert.False(VeDichTurn.Capabilities(undecided, Now).CanStorePower);
        Assert.Equal("NO_TURN", CodeOf(() => VeDichTurn.DeclarePower(undecided, "b", PowerKind.STAR)));
    }

    [Fact]
    public void A_staged_power_can_be_cancelled_until_it_is_spent()
    {
        var staged = VeDichTurn.DeclarePower(Picked2(), "a", PowerKind.STAR);

        var withStaged = VeDichTurn.Capabilities(staged, Now);
        Assert.False(withStaged.CanStorePower);
        Assert.True(withStaged.CanUnstagePower);

        var cancelled = VeDichTurn.Capabilities(VeDichTurn.DeclarePower(staged, "a", null), Now);
        Assert.True(cancelled.CanStorePower);
        Assert.False(cancelled.CanUnstagePower);

        var spent = VeDichTurn.Capabilities(
            VeDichTurn.OpenPhase2Question(staged, "40-1", Now), Now);
        Assert.False(spent.CanStorePower);
        Assert.False(spent.CanUnstagePower);
    }

    [Fact]
    public void A_spent_power_set_offers_no_declaration_on_the_next_turn()
    {
        var state = Picked2();
        state = VeDichTurn.DeclarePower(state, "a", PowerKind.STAR);
        state = VeDichTurn.OpenPhase2Question(state, "40-1", Now);
        state = VeDichTurn.RevealQuestion(state, Now);
        state = VeDichTurn.StartClock(state, Now);
        state = VeDichTurn.CloseCurrentAnswer(state, Later);
        state = Resolve(state, true, null, Later);
        state = VeDichTurn.PickPhase2(state, "a", ["40-2"]);

        var caps = VeDichTurn.Capabilities(state, Now);

        Assert.False(caps.CanStorePower);
    }

    [Fact]
    public void An_assigned_race_must_settle_before_the_turn_can_be_resolved()
    {
        var state = Picked2();
        var duel = VeDichTurn.StartClock(VeDichTurn.RevealQuestion(VeDichTurn.OpenPhase2Question(
            VeDichTurn.DeclarePower(state, "a", PowerKind.ASSIGN, "b"), "40-1", Now), Now), Now);

        Assert.False(VeDichTurn.Capabilities(duel, Now).CanResolve);

        // The duel runs on the question's clock (40 → 30 s) and settles when it ends.
        Assert.True(VeDichTurn.Capabilities(duel, Later).CanResolve);
    }

    [Fact]
    public void An_oral_question_is_closed_before_it_can_be_resolved()
    {
        Assert.False(VeDichTurn.Capabilities(Revealed(), Now).CanResolve);
        Assert.False(VeDichTurn.Capabilities(Clocked(), Later).CanResolve);
        Assert.True(VeDichTurn.Capabilities(BuzzWindow(), Later).CanResolve);
    }

    [Fact]
    public void Answering_needs_a_started_unlocked_typed_window()
    {
        var open = Phase1Open();
        Assert.False(VeDichTurn.CanAnswer(open, "a"));

        var clocked = VeDichTurn.StartClock(VeDichTurn.RevealQuestion(open, Now), Now);
        Assert.True(VeDichTurn.CanAnswer(clocked, "a"));
        Assert.True(VeDichTurn.CanAnswer(clocked, "b"));
    }

    [Fact]
    public void Buzzing_needs_an_open_window_and_an_eligible_player()
    {
        var open = BuzzWindow();

        Assert.True(VeDichTurn.CanBuzz(open, "b", Later));
        Assert.False(VeDichTurn.CanBuzz(open, "a", Later));

        var buzzed = VeDichTurn.Buzz(open, "b", Later);
        Assert.False(VeDichTurn.CanBuzz(buzzed, "a", Later));
    }

    [Fact]
    public void EveryOtherPlayerMayBuzzOnceTheAnswerClockRunsOut()
    {
        // §7.4 the two ways in: the 5 s window after the turn player's answer clock
        // (everyone else), and the assigned duel. Both must hand the players a buzz.
        var reopened = BuzzWindow();

        Assert.Equal(AnswerEligibility.Others, reopened.Open!.Window.Eligibility);
        Assert.Equal("a", reopened.Open!.Window.TurnPlayerId);
        Assert.True(VeDichTurn.CanBuzz(reopened, "b", Later));
        Assert.False(VeDichTurn.CanBuzz(reopened, "a", Later));

        var revealedDuel = VeDichTurn.RevealQuestion(VeDichTurn.OpenPhase2Question(
            VeDichTurn.DeclarePower(Picked2(), "a", PowerKind.ASSIGN, "b"), "40-1", Now), Now);
        Assert.False(VeDichTurn.CanBuzz(revealedDuel, "a", Now));

        var duel = VeDichTurn.StartClock(revealedDuel, Now);
        Assert.True(VeDichTurn.CanBuzz(duel, "a", Now));
        Assert.True(VeDichTurn.CanBuzz(duel, "b", Now));
    }
}
