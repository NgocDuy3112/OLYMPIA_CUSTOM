using System.Text.Json;

namespace AOC.Api.Modules.Live;

/// <summary>
/// Which questions a round has put into play. Each round keeps its own trace of that — the
/// questions it has played, the ones it has picked for a turn, the hint it opened — so the
/// answer is read from the state rather than from the action that caused it, and stays right
/// even for a live record written before this existed. A state it cannot read records nothing:
/// usage is a record of what happened, never a reason for the operator's action to fail.
/// </summary>
public static class LiveQuestionUsage
{
    public static List<string> InPlay(string roundId, JsonElement raw, string? keywordQuestionId)
    {
        if (LiveFacts.IsWaitingState(raw)) return [];
        if (raw.ValueKind != JsonValueKind.Object || !raw.EnumerateObject().Any()) return [];

        try
        {
            return roundId switch
            {
                "ve-dich" => VeDich(raw),
                "giai-ma" => GiaiMa(raw, keywordQuestionId),
                "but-pha" => ButPha(raw),
                "khoi-dong" => KhoiDong(raw),
                _ => []
            };
        }
        catch (LiveStateError)
        {
            return [];
        }
    }

    private static List<string> VeDich(JsonElement raw)
    {
        var state = LiveState.ParseVeDich(raw);
        var ids = new List<string>();
        ids.AddRange(state.Played.Select(question => question.Id));
        ids.AddRange(state.PendingPicks.Select(question => question.Id));
        if (state.TurnQuestions is not null) ids.AddRange(state.TurnQuestions.Select(question => question.Id));
        if (state.Open is not null) ids.Add(state.Open.Question.Id);
        return Distinct(ids);
    }

    private static List<string> GiaiMa(JsonElement raw, string? keywordQuestionId)
    {
        var state = LiveState.ParseGiaiMa(raw);
        var ids = new List<string>(state.Picked);
        if (state.OpenHint is not null) ids.Add(state.OpenHint);
        if (state.KeywordClosesAt is not null && keywordQuestionId is not null) ids.Add(keywordQuestionId);
        return Distinct(ids);
    }

    private static List<string> ButPha(JsonElement raw)
    {
        var state = LiveState.ParseButPha(raw);
        var played = state.QuestionIds.Take(state.Cursor);
        var ids = new List<string>(played);
        if (state.Cursor < state.QuestionIds.Count && state.QuestionRevealedAt is not null)
            ids.Add(state.QuestionIds[state.Cursor]);
        return Distinct(ids);
    }

    private static List<string> KhoiDong(JsonElement raw)
    {
        var state = LiveState.ParseKhoiDong(raw);
        var ids = new List<string>();
        foreach (var run in state.Runs.Values)
        {
            ids.AddRange(run.QuestionIds.Take(run.Cursor));
            if (state.ClockStarted && run.Cursor < run.QuestionIds.Count && !run.Ended)
                ids.Add(run.QuestionIds[run.Cursor]);
        }
        if (state.Phase2 is { } phase2)
            ids.AddRange(phase2.QuestionIds.Take(phase2.Index + 1));
        return Distinct(ids);
    }

    private static List<string> Distinct(List<string> ids)
        => ids.Where(id => !string.IsNullOrWhiteSpace(id)).Distinct(StringComparer.Ordinal).ToList();
}
