using System.Text.Json;
using AOC.Api.Http;
using AOC.Api.Modules.Live;
using AOC.Api.Shared;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;
using Xunit;

namespace AOC.Tests.Modules;

public class VeDichViewTests
{
    private const string Now = "2026-01-01T12:00:00.000Z";

    private static List<VeDichQuestion> Board()
    {
        var cells = new List<VeDichQuestion>();
        foreach (var value in new[] { 20, 30, 40, 50 })
        {
            var count = value < 40 ? 6 : 4;
            for (var n = 1; n <= count; n++)
                cells.Add(new VeDichQuestion { Id = $"{value}-{n}", Value = value });
        }
        return cells;
    }

    private static VeDichPlayerState Player(string id) => new()
    {
        Id = id,
        Score = 0,
        Powers = PowerSet.Fresh()
    };

    private static List<MatchQuestion> Questions()
    {
        var questions = new List<MatchQuestion>();
        foreach (var cell in Board())
        {
            questions.Add(new MatchQuestion
            {
                Id = cell.Id,
                RoundId = "ve-dich",
                TurnId = "t1",
                Position = 0,
                Mode = QuestionMode.text,
                Kind = QuestionKind.TEXT,
                QuestionText = $"Câu {cell.Value}",
                Points = cell.Value,
                Payload = new QuestionPayload.Text(["đáp án"]),
                SourceId = cell.Id
            });
        }
        return questions;
    }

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

    private static Dictionary<string, object?> ViewOf(VeDichState state, string userId, string now = Now,
        List<MatchQuestion>? questions = null) =>
        LiveView.BuildPlayerView(new LiveView.ViewInput(
            "m1", "ve-dich", 1, now, userId, state, [], Questions: questions ?? Questions()));

    /// <summary>A bank question authored as CHOICE — possible only when a tournament's round
    /// config widens `allowedKinds` (`TournamentsService.AssertRoundRules` accepts it).</summary>
    private static List<MatchQuestion> ChoiceQuestions(string questionId) =>
        Questions().Select(q => q.Id == questionId
            ? q with
            {
                Kind = QuestionKind.CHOICE,
                Payload = new QuestionPayload.Choice(
                    [new ChoiceOption("a", "A"), new ChoiceOption("b", "B")], ["a"])
            }
            : q).ToList();

    private static SanitizedQuestion ShippedQuestion(Dictionary<string, object?> view) =>
        Assert.IsType<SanitizedQuestion>(
            Assert.IsType<Dictionary<string, object?>>(
                Assert.IsType<List<object?>>(view["open"])[0])["question"]);

    private static Dictionary<string, object?> View(VeDichState state) => ViewOf(state, "u1");

    private static Dictionary<string, object?> MeOf(Dictionary<string, object?> view)
        => Assert.IsType<Dictionary<string, object?>>(view["me"]);

    private static Dictionary<string, string> WhereOf(Dictionary<string, object?> view)
    {
        var board = Assert.IsType<List<object?>>(view["board"]);
        var map = new Dictionary<string, string>();
        foreach (var entry in board)
        {
            var row = Assert.IsType<Dictionary<string, object?>>(entry);
            map[row["questionId"]!.ToString()!] = row["where"]!.ToString()!;
        }
        return map;
    }

    [Fact]
    public void AQuestionPlayedInPhase1_ReadsTakenInPhase2()
    {
        var state = VeDichTurn.CreateVeDich(Board(), [Player("a"), Player("b")]);
        var first = Resolve(VeDichTurn.PickPhase1(state, "a", "20-1"), true, null, Now);
        var second = Resolve(VeDichTurn.PickPhase1(VeDichTurn.AdvanceTurn(first), "b", "30-1"), true, null, Now);
        var ended = VeDichTurn.BeginPhase2(VeDichTurn.AdvanceTurn(second));

        var where = WhereOf(View(ended));

        Assert.Equal("taken", where["20-1"]);
        Assert.Equal("free", where["20-2"]);
        Assert.Equal("free", where["40-1"]);
    }

    [Fact]
    public void TheTurnPlayerFollowsTheDesignatedSeatNotTheRosterOrder()
    {
        // Phase 2 sorts the roster by score ascending; the console's pick is what
        // decides the turn, not that order.
        var state = VeDichTurn.CreateVeDich(Board(), [Player("u1"), Player("u2"), Player("u3")]);
        state = VeDichTurn.BeginPhase2(state);
        state = VeDichTurn.SetTurn(state, "u3");

        var view = ViewOf(state, "u3");

        Assert.Equal("u3", view["turnPlayerId"]);
        Assert.Equal("u3", view["selectedPlayerId"]);
        Assert.Equal(true, MeOf(view)["isMyTurn"]);
        Assert.Equal(false, MeOf(ViewOf(state, "u1"))["isMyTurn"]);
    }

    [Fact]
    public void WithNobodyDesignatedNoPlayerIsToldItIsTheirTurn()
    {
        var state = VeDichTurn.BeginPhase2(
            VeDichTurn.CreateVeDich(Board(), [Player("u1"), Player("u2")]));

        var view = ViewOf(state, "u1");

        Assert.Null(view["turnPlayerId"]);
        Assert.Null(view["selectedPlayerId"]);
        Assert.Equal(false, MeOf(view)["isMyTurn"]);
        var console = Assert.IsType<Dictionary<string, object?>>(view["console"]);
        Assert.Empty(Assert.IsType<List<PowerKind>>(console["powersLeft"]));
    }

    [Fact]
    public void AfterTheAnswerClockRunsOutTheOtherPlayersGetTheirBuzz()
    {
        // §7.4: the turn player answers orally, the question's clock runs out, then
        // the console opens the 5 s buzz window — everyone but the answerer may buzz.
        var opened = VeDichTurn.OpenPhase2Question(
            VeDichTurn.PickPhase2(VeDichTurn.SetTurn(
                VeDichTurn.BeginPhase2(VeDichTurn.CreateVeDich(Board(), [Player("u1"), Player("u2")])),
                "u1"), "u1", ["40-1"]), "40-1", Now);
        var clocked = VeDichTurn.StartClock(VeDichTurn.RevealQuestion(opened, Now), Now);
        var buzzAt = "2026-01-01T12:00:31.000Z";
        var racing = VeDichTurn.CloseCurrentAnswer(clocked, buzzAt);

        var other = ViewOf(racing, "u2", buzzAt);
        var answerer = ViewOf(racing, "u1", buzzAt);

        Assert.Equal(true, MeOf(other)["canBuzz"]);
        Assert.Equal(false, MeOf(answerer)["canBuzz"]);
        var open = Assert.IsType<List<object?>>(other["open"])[0];
        var entry = Assert.IsType<Dictionary<string, object?>>(open);
        Assert.NotNull(entry["deadlineAt"]);

        var buzzed = VeDichTurn.Buzz(racing, "u2", buzzAt);
        Assert.Equal("u2", buzzed.Open!.Window.Buzzer);
        Assert.Equal(false, MeOf(ViewOf(buzzed, "u1", buzzAt))["canBuzz"]);
    }

    [Fact]
    public void AFallenChoiceQuestionShipsNoOptionsOnTheOralTurn()
    {
        // §7.4: a 20/30 question that falls from chung into rieng is answered orally, no
        // audience face — how it is answered belongs to the variant, not to its bucket.
        var state = VeDichTurn.RevealQuestion(
            VeDichTurn.OpenPhase2Question(
                VeDichTurn.PickPhase2(VeDichTurn.SetTurn(
                    VeDichTurn.BeginPhase2(
                        VeDichTurn.CreateVeDich(Board(), [Player("u1"), Player("u2")])),
                    "u1"), "u1", ["40-1"]), "40-1", Now), Now);

        var question = ShippedQuestion(ViewOf(state, "u2", Now, ChoiceQuestions("40-1")));

        Assert.Null(question.Payload.Options);
        Assert.Equal("Câu 40", question.QuestionText);
    }

    [Fact]
    public void AChoiceQuestionOnTheTypedChungTurnKeepsItsOptions()
    {
        // The chung turn the console actually plays: one question per player, a confirmed
        // batch, and a typed window — options there are the answer box.
        var chung = VeDichTurn.ConfirmPicks(VeDichTurn.PickRound(
            VeDichTurn.CreateVeDich(Board(), [Player("u1"), Player("u2")]), ["20-1", "20-2"]));
        var state = VeDichTurn.RevealQuestion(
            VeDichTurn.OpenPending(chung, "20-1"), Now);

        var question = ShippedQuestion(ViewOf(state, "u1", Now, ChoiceQuestions("20-1")));

        Assert.Equal(2, question.Payload.Options!.Count);
    }

    [Fact]
    public void Phase1_DefersTheBigBandsInsteadOfCallingThemTaken()
    {
        var state = VeDichTurn.CreateVeDich(Board(), [Player("a")]);

        var where = WhereOf(View(state));

        Assert.Equal("free", where["20-1"]);
        Assert.Equal("deferred", where["40-1"]);
        Assert.Equal("deferred", where["50-1"]);
    }

    [Fact]
    public void ClearingThePicksClearsTheConsoleStrip()
    {
        var state = VeDichTurn.CreateVeDich(Board(), [Player("a"), Player("b")]);
        var picked = VeDichTurn.ConfirmPicks(
            VeDichTurn.PickRound(state, ["20-1", "20-2"]));
        var cleared = VeDichTurn.ClearPicks(picked);

        var facts = LiveFacts.ConsoleFacts(
            "ve-dich", JsonSerializer.SerializeToElement(cleared, JsonApi.Options), Now);

        Assert.NotNull(facts);
        Assert.Empty(Assert.IsType<List<string>>(facts["turnQuestions"]));
        Assert.Empty(Assert.IsType<List<int>>(facts["turnValues"]));
    }
}
