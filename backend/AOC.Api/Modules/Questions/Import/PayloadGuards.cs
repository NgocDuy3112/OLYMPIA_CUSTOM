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

    private static QuestionError Fail(string message, List<string>? details = null)
        => new(QuestionErrorCode.VALIDATION, message, details ?? []);
}
