using AOC.Domain.Contracts;

namespace AOC.Api.Shared;

public sealed record SanitizedPayload(
    int? CodeLength = null
);
