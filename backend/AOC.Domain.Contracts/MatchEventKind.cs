using System.Text.Json.Serialization;

namespace AOC.Domain.Contracts;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum MatchEventKind
{
    PICK,
    BUZZ,
    POWER
}
