using System.Text.Json;
using AOC.Api.Modules.Live;
using AOC.Api.Shared;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;
using Xunit;

namespace AOC.Tests.Modules;

public class LegacyPayloadLiveViewTests
{
    private const string Now = "2026-01-01T12:00:41.000Z";

    private const string LegacyChoiceOnly =
        """{"options":[{"id":"a","text":"Hà Nội"},{"id":"b","text":"Huế"}],"correctSet":["a"]}""";

    private const string LegacyBridgeOnly = """{"type":"ORAL"}""";

    private static QuestionPayload Legacy(string payload)
        => JsonSerializer.Deserialize<QuestionPayload>(payload, JsonDefaults.Options)!;

    private static MatchQuestion Question(string id, string roundId, int points, string payload) => new()
    {
        Id = id,
        RoundId = roundId,
        TurnId = "phase1",
        Position = 0,
        Mode = QuestionMode.text,
        Kind = QuestionKind.TEXT,
        QuestionText = $"Câu {id}",
        Points = points,
        Payload = Legacy(payload),
        SourceId = id
    };

    private static SanitizedQuestion ShippedOf(Dictionary<string, object?> view)
        => Assert.IsType<SanitizedQuestion>(
            Assert.IsType<Dictionary<string, object?>>(
                Assert.IsType<List<object?>>(view["open"])[0])["question"]);

    [Fact]
    public void AnAssignedLegacyQuestionStillReachesATypedLiveRound()
    {
        var questions = new List<MatchQuestion> { Question("bp-1", "but-pha", 10, LegacyChoiceOnly) };
        var state = new ButPhaState
        {
            QuestionIds = ["bp-1", "bp-2"],
            QuestionRevealedAt = "2026-01-01T12:00:10.000Z",
            Window = AnswerWindow.TypedEveryone(30).OpenFor("2026-01-01T12:00:10.000Z", 30)
        };

        var view = LiveView.BuildPlayerView(new LiveView.ViewInput(
            "m1", "but-pha", 1, Now, "u1", state, [], Questions: questions));

        var shipped = ShippedOf(view);
        Assert.Equal("Câu bp-1", shipped.QuestionText);
        Assert.Null(shipped.Payload.CodeLength);
    }

    [Fact]
    public void AnAssignedLegacyQuestionStillReachesAnOralLiveRound()
    {
        var questions = BoardQuestions("40-1", LegacyChoiceOnly);
        var state = VeDichTurn.RevealQuestion(
            VeDichTurn.OpenPhase2Question(
                VeDichTurn.PickPhase2(
                    VeDichTurn.SetTurn(
                        VeDichTurn.BeginPhase2(
                            VeDichTurn.CreateVeDich(Board(), [Player("u1"), Player("u2")])),
                        "u1"), "u1", ["40-1"]), "40-1"), Now);

        var view = LiveView.BuildPlayerView(new LiveView.ViewInput(
            "m1", "ve-dich", 1, Now, "u2", state, [], Questions: questions));

        var shipped = ShippedOf(view);
        Assert.Equal("Câu 40-1", shipped.QuestionText);
        Assert.Null(shipped.Payload.CodeLength);
    }

    [Fact]
    public void ThePublicFeedHidesTheAnswersOfALegacyQuestion()
    {
        var questions = new List<MatchQuestion>
        {
            Question("q1", "khoi-dong", 10, LegacyChoiceOnly),
            Question("q2", "khoi-dong", 10, LegacyBridgeOnly)
        };

        var publicQuestions = LiveFacts.PublicQuestions(questions);

        Assert.All(publicQuestions, q => Assert.Empty(Assert.IsType<QuestionPayload.Text>(q.Payload).AcceptedAnswers));
        Assert.All(publicQuestions, q => Assert.Equal(QuestionKind.TEXT, q.Kind));
    }

    [Fact]
    public void AssignedQuestionsThatWereNeverOpenedStillCarryTheirValuesIntoTheView()
    {
        var questions = new List<MatchQuestion>
        {
            Question("20-1", "ve-dich", 20, LegacyChoiceOnly),
            Question("20-2", "ve-dich", 20, LegacyBridgeOnly)
        };
        var state = VeDichTurn.ConfirmPicks(VeDichTurn.PickRound(
            VeDichTurn.CreateVeDich(Board(), [Player("u1"), Player("u2")]), ["20-1", "20-2"]));

        var view = LiveView.BuildPlayerView(new LiveView.ViewInput(
            "m1", "ve-dich", 1, Now, "u1", state, [], Questions: questions));

        var board = Assert.IsType<List<object?>>(view["board"]);
        Assert.Equal(2, board.Count);
        Assert.All(board, cell =>
            Assert.Equal("pending", Assert.IsType<Dictionary<string, object?>>(cell)["where"]));
    }

    private static List<VeDichQuestion> Board()
    {
        var cells = new List<VeDichQuestion>();
        foreach (var value in new[] { 20, 30, 40, 50 })
        {
            var count = value < 40 ? 6 : 4;
            for (var n = 1; n <= count; n += 1)
                cells.Add(new VeDichQuestion { Id = $"{value}-{n}", Value = value });
        }
        return cells;
    }

    private static List<MatchQuestion> BoardQuestions(string legacyId, string payload)
        => Board().Select(cell => Question(cell.Id, "ve-dich", cell.Value, cell.Id == legacyId ? payload : """{"acceptedAnswers":["đáp án"]}"""))
            .ToList();

    private static VeDichPlayerState Player(string id) => new()
    {
        Id = id,
        Score = 0,
        Powers = PowerSet.Fresh()
    };
}
