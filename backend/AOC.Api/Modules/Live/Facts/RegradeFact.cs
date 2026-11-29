using AOC.Domain.Contracts;

namespace AOC.Api.Modules.Live;

public sealed record RegradeFact(
    string QuestionId,
    string UserId,
    int PointsAwarded,
    Verdict? Verdict) : LiveFact
{
    public const string TypeName = "regrade";
}
