namespace AOC.Api.Modules.Live;

public sealed record MatchController(Guid Id, string Name, bool Active);

/// <summary>Who handed the match to whom. The previous holder is kept by id, because the
/// point of the row is that a desk lost something it did not hand over itself.</summary>
public sealed record MatchControlAudit(string? From, string To, bool Takeover);
