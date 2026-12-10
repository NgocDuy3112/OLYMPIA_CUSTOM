using System.Text.Json;
using System.Text.Json.Serialization;

namespace AOC.Domain.Contracts;

public sealed class QuestionPayloadConverter : JsonConverter<QuestionPayload>
{
    public override QuestionPayload? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        using var doc = JsonDocument.ParseValue(ref reader);
        var root = doc.RootElement;
        if (root.ValueKind != JsonValueKind.Object) throw new JsonException("question payload must be an object");

        if (root.TryGetProperty("code", out var code))
            return new QuestionPayload.Keyword(code.GetString() ?? "");

        if (root.TryGetProperty("acceptedAnswers", out var answers))
            return new QuestionPayload.Text(answers.Deserialize<List<string>>(options) ?? []);

        // Payloads written before the choice face was dropped carry options and a correct set
        // and no accepted answers. The answer they meant is the correct options' own text —
        // derive it here rather than throw, so a row the migration missed fails at the desk's
        // eyes (an answer it can correct) instead of a 500 on the projector.
        var derived = DeriveAccepted(root, options);
        if (derived is not null) return new QuestionPayload.Text(derived);

        // Nothing to read at all: an old bridge key, an empty object. An empty answer list is a
        // question the desk judges by ear, not a reason to lose the request.
        return new QuestionPayload.Text([]);
    }

    private static List<string>? DeriveAccepted(JsonElement root, JsonSerializerOptions options)
    {
        if (!root.TryGetProperty("options", out var optionsElement)
            || optionsElement.ValueKind != JsonValueKind.Array) return null;
        if (!root.TryGetProperty("correctSet", out var correctElement)
            || correctElement.ValueKind != JsonValueKind.Array) return null;

        var correct = correctElement.Deserialize<List<string>>(options) ?? [];
        var texts = new List<string>();
        foreach (var option in optionsElement.EnumerateArray())
        {
            if (!option.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.String) continue;
            if (!correct.Contains(id.GetString() ?? "")) continue;
            if (!option.TryGetProperty("text", out var text) || text.ValueKind != JsonValueKind.String) continue;
            var value = text.GetString() ?? "";
            if (value.Trim().Length > 0) texts.Add(value);
        }
        return texts.Count > 0 ? texts : null;
    }

    public override void Write(Utf8JsonWriter writer, QuestionPayload value, JsonSerializerOptions options)
    {
        writer.WriteStartObject();
        switch (value)
        {
            case QuestionPayload.Text text:
                writer.WritePropertyName("acceptedAnswers");
                JsonSerializer.Serialize(writer, text.AcceptedAnswers, options);
                break;
            case QuestionPayload.Keyword keyword:
                writer.WriteString("code", keyword.Code);
                break;
        }
        writer.WriteEndObject();
    }
}
