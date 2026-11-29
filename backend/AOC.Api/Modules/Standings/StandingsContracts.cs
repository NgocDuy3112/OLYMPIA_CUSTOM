using AOC.Domain.Tournament;

namespace AOC.Api.Modules.Standings;

public sealed record GroupBlock(string Id, int GroupPoints, List<GroupRow> Rows);

public sealed record GroupRow(
    string UserId, string DisplayName, int MatchesPlayed, int BankedPoints,
    GroupStage.Averages Averages);

public sealed record WildcardRow(
    string UserId, string DisplayName, int MatchesPlayed, int BankedPoints,
    GroupStage.Averages Averages, double Avg);

public sealed record UnassignedRow(string UserId, string DisplayName);

public sealed record GroupTables(
    List<GroupBlock> Groups, List<UnassignedRow> Unassigned, List<WildcardRow> Wildcard);
