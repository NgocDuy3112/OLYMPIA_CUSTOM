using System.Text.Json.Serialization;
using AOC.Domain.Contracts;

namespace AOC.Domain.Gameplay.Turns;

public sealed record OpenQuestion
{
    [JsonPropertyName("question")] public required VeDichQuestion Question { get; init; }
    [JsonPropertyName("answerer")] public required string Answerer { get; init; }
    [JsonPropertyName("power")] public PowerKind? Power { get; init; }

    [JsonPropertyName("window")]
    public AnswerWindow Window { get; init; } = AnswerWindow.OralCurrentTurn("");

    [JsonPropertyName("revealed")] public bool Revealed { get; init; }

    /// <summary>The verdicts this question already holds, seat → correct. The console
    /// grades one seat at a time in Về đích Riêng and the points land at that press, so
    /// the engine has to remember what it paid: a flipped verdict is the new payout minus
    /// the old one. An older state without the property parses to an empty map.</summary>
    [JsonPropertyName("verdicts")]
    public Dictionary<string, bool> Verdicts { get; init; } = [];
}
