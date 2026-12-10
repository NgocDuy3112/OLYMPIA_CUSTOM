using System.Text.Json;
using AOC.Domain.Contracts;

namespace AOC.Api.Modules.Questions;

public static class PayloadGuards
{
    public static void AssertPayloadForKind(QuestionKind kind, JsonElement payload)
    {
        var p = payload.ValueKind == JsonValueKind.Object
            ? payload
            : JsonSerializer.SerializeToElement(new { });

        switch (kind)
        {
            case QuestionKind.TEXT:
            {
                if (!p.TryGetProperty("acceptedAnswers", out var accepted) || accepted.ValueKind != JsonValueKind.Array)
                    throw Fail("TEXT questions require payload.acceptedAnswers");
                if (accepted.GetArrayLength() == 0)
                    throw Fail("TEXT questions require at least one accepted answer");
                AssertFace(p);
                return;
            }
            default:
            {
                if (!p.TryGetProperty("code", out var code) || code.ValueKind != JsonValueKind.String
                    || code.GetString()!.Length == 0)
                    throw Fail("KEYWORD questions require a non-empty payload.code");
                return;
            }
        }
    }

    private static void AssertFace(JsonElement p)
    {
        if (!p.TryGetProperty("options", out var options) || options.ValueKind != JsonValueKind.Array)
            return;
        var optionList = options.EnumerateArray().ToList();
        if (optionList.Count == 0) return;
        if (optionList.Count < 2)
            throw Fail("a choice face needs at least two options");
        if (!p.TryGetProperty("correctSet", out var correctSet) || correctSet.ValueKind != JsonValueKind.Array)
            throw Fail("a choice face needs payload.correctSet");

        var ids = optionList
            .Select(o => o.TryGetProperty("id", out var id) ? id.GetString() ?? "" : "")
            .ToList();
        if (ids.Distinct().Count() != ids.Count)
            throw Fail("choice option ids must be unique");

        var correctList = correctSet.EnumerateArray().Select(c => c.ToString()).ToList();
        if (correctList.Count != 1)
            throw Fail("a choice face names exactly one correct option");
        var unknown = correctList.Where(id => !ids.Contains(id)).ToList();
        if (unknown.Count > 0)
            throw Fail("correctSet must reference existing option ids",
                unknown.Select(id => $"unknown option id \"{id}\"").ToList());
    }

    private static QuestionError Fail(string message, List<string>? details = null)
        => new(QuestionErrorCode.VALIDATION, message, details ?? []);
}
