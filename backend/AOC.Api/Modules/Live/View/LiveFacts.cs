using System.Text.Json;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Live;

public static class LiveFacts
{
    public static JsonElement WaitingMarker() =>
        JsonSerializer.SerializeToElement(new { waiting = true }, JsonApiOptions.Options);

    public static bool IsWaitingState(JsonElement raw) => LiveState.IsWaitingMarker(raw);

    public static bool IsRoundEnded(string roundId, JsonElement raw)
    {
        if (IsWaitingState(raw)) return false;
        if (raw.ValueKind != JsonValueKind.Object || !raw.EnumerateObject().Any()) return false;
        return roundId switch
        {
            "giai-ma" => LiveState.ParseGiaiMa(raw).Step == "ended",
            "but-pha" => LiveState.ParseButPha(raw).Ended,
            "khoi-dong" => LiveState.ParseKhoiDong(raw).Ended,
            "ve-dich" => LiveState.ParseVeDich(raw).Ended,
            _ => true
        };
    }

    public static Dictionary<string, object?>? ConsoleFacts(string roundId, JsonElement raw, string now,
        IReadOnlyList<MatchQuestion>? questions = null)
    {
        if (IsWaitingState(raw)) return null;
        if (raw.ValueKind != JsonValueKind.Object || !raw.EnumerateObject().Any()) return null;

        switch (roundId)
        {
            case "giai-ma":
            {
                var state = LiveState.ParseGiaiMa(raw);
                return new Dictionary<string, object?>
                {
                    ["hintsRemaining"] = GiaiMaTurn.RemainingHints(state),
                    ["hintsPicked"] = state.Picked,
                    ["openHintId"] = state.OpenHint,
                    ["windowOpen"] = GiaiMaTurn.IsWindowOpen(state, now),
                    ["keywordWindowOpen"] = GiaiMaTurn.KeywordWindowRunning(state, now),
                    ["hintsLocked"] = state.HintWindow.Locked && state.OpenHint is not null,
                    ["players"] = state.Players.Select(p => (object)new Dictionary<string, object?>
                    {
                        ["id"] = p.Id,
                        ["keywordLocked"] = p.KeywordLocked,
                        ["eliminated"] = p.Eliminated
                    }).ToList(),
                    ["hintIds"] = HintIdsOf(questions)
                };
            }
            case "ve-dich":
            {
                var state = LiveState.ParseVeDich(raw);
                var turnPlayer = VeDichTurn.TurnPlayer(state);
                var open = state.Open;
                var facts = new Dictionary<string, object?>
                {
                    ["phase"] = state.Phase,
                    ["turnPlayerId"] = turnPlayer?.Id,
                    ["openStage"] = LiveView.StageOfWindow(open),
                    ["revealed"] = open?.Revealed ?? false,
                    ["clockStarted"] = open is not null && open.Window.HasStarted,
                    ["answererId"] = open?.Answerer,
                    ["buzzerId"] = open?.Window.Buzzer,
                    ["buzzerMs"] = open?.Window.BuzzerMs,
                    ["power"] = open?.Power,
                    ["pendingQuestionId"] = state.PendingPicks.Count > 0 ? state.PendingPicks[0].Id : null,
                    ["pendingValues"] = state.PendingPicks.Select(q => q.Value).ToList(),
                    ["turnQuestions"] = (state.TurnQuestions ?? []).Select(q => q.Id).ToList(),
                    ["turnValues"] = (state.TurnQuestions ?? []).Select(q => q.Value).ToList(),
                    ["picksConfirmed"] = state.PicksConfirmed,
                    ["pickCount"] = state.Rules.PickCount,
                    ["powersLeft"] = turnPlayer?.Powers.Available ?? [],
                    ["stagedPower"] = LiveView.StagedPowerOf(turnPlayer),
                    ["turnPowerUsed"] = turnPlayer?.Powers.UsedThisTurn ?? false
                };
                if (state.Phase == 2) facts["turnPicked"] = state.TurnPicked;
                return facts;
            }
            case "khoi-dong":
            {
                var state = LiveState.ParseKhoiDong(raw);
                var p2 = state.Phase2;
                return new Dictionary<string, object?>
                {
                    ["stage"] = StageOf(state.Flow),
                    ["ended"] = state.Ended,
                    ["phase2Begun"] = p2 is not null,
                    ["phase2Closed"] = p2?.Closed ?? false,
                    ["questionIndex"] = p2?.Index ?? 0,
                    ["questionCount"] = p2?.QuestionIds.Count ?? 0,
                    ["windowOpen"] = p2 is not null && !p2.Closed
                        && p2.Window.IsOpen(DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"))
                };
            }
            case "but-pha":
            {
                var state = LiveState.ParseButPha(raw);
                return new Dictionary<string, object?>
                {
                    ["questionId"] = ButPhaTurn.OpenQuestionId(state),
                    ["opened"] = state.QuestionRevealedAt is not null,
                    ["clockStarted"] = state.Window.HasStarted
                };
            }
            default:
                return new Dictionary<string, object?>();
        }
    }

    private static List<string> HintIdsOf(IReadOnlyList<MatchQuestion>? questions)
        => (questions ?? [])
            .Where(q => q.RoundId == "giai-ma" && q.Kind != QuestionKind.KEYWORD)
            .OrderBy(q => q.Position)
            .Select(q => q.Id)
            .ToList();

    private static string StageOf(Flow flow) => flow == Flow.rieng ? "phase1" : "phase2";

    public static List<MatchQuestion> PublicQuestions(List<MatchQuestion> questions)
        => questions.Select(q => q with { Payload = PublicPayloadOf(q.Payload) }).ToList();

    private static QuestionPayload PublicPayloadOf(QuestionPayload payload) => payload switch
    {
        QuestionPayload.Keyword keyword => new QuestionPayload.Keyword(new string('*', keyword.Code.Length)),
        QuestionPayload.Text => new QuestionPayload.Text([]),
        _ => throw new LiveStateError("unknown question payload shape", ["payload"])
    };
}
