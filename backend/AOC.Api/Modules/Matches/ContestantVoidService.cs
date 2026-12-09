using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Standings;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Matches;

/// <summary>
/// Takes a departed contestant out of the results already on the record.
///
/// Removing a contestant is a roster action, but their line in a scored match is what the
/// standings and the group tables are built from. Leaving it there keeps a ghost in the
/// table; the rule the desk asked for is the other one — their line goes, and the contestants
/// below take the place it held. Scores are never touched, only membership and rank.
/// </summary>
public sealed class ContestantVoidService(AOCDbContext db, StandingsService standings)
{
    public sealed record VoidReport(List<Guid> MatchIds, List<Guid> TournamentIds)
    {
        public static VoidReport Empty { get; } = new([], []);
    }

    /// <summary>
    /// Voids one contestant everywhere their result is recorded — across every tournament, or
    /// the matches of one. Rows are rewritten in place, so the record keeps the match and the
    /// other contestants keep their scores.
    /// </summary>
    public async Task<VoidReport> VoidAsync(Guid? tournamentId, Guid userId)
    {
        var query = db.MatchResults.AsQueryable();
        if (tournamentId is { } only) query = query.Where(row => row.TournamentId == only);

        var rows = await query.ToListAsync();
        var report = Rewrite(rows, [userId]);
        if (report.MatchIds.Count > 0) await db.SaveChangesAsync();

        await RecomputeAsync(report.TournamentIds);
        return report;
    }

    /// <summary>
    /// Voids seats that were taken out of a single match. Only a match that has not started can
    /// have its lineup edited, and such a match may still carry results the desk typed in by
    /// hand before the rules froze.
    /// </summary>
    public async Task<VoidReport> VoidInMatchAsync(Guid matchId, IReadOnlyCollection<Guid> userIds)
    {
        if (userIds.Count == 0) return VoidReport.Empty;
        var rows = await db.MatchResults.Where(row => row.MatchId == matchId).ToListAsync();
        var report = Rewrite(rows, userIds);
        if (report.MatchIds.Count > 0)
        {
            await db.SaveChangesAsync();
            await RecomputeAsync(report.TournamentIds);
        }
        return report;
    }

    /// <summary>
    /// Recomputes the tables a rewrite touched. The erase path calls it again after the roster
    /// row is gone, so the standings are built from the roster that is actually left.
    /// </summary>
    public async Task RecomputeAsync(IEnumerable<Guid> tournamentIds)
    {
        foreach (var tournamentId in tournamentIds.Distinct())
            await standings.RecomputeStandingsAsync(tournamentId.ToString());
    }

    private static VoidReport Rewrite(List<MatchResultEntity> rows, IReadOnlyCollection<Guid> userIds)
    {
        var removed = userIds.Select(id => id.ToString()).ToHashSet();
        var touchedMatches = new List<Guid>();
        var touchedTournaments = new HashSet<Guid>();

        foreach (var row in rows)
        {
            var entries = JsonDefaults.Deserialize<List<ResultEntry>>(row.Results) ?? [];
            if (!entries.Any(entry => removed.Contains(entry.UserId))) continue;

            var remaining = entries.Where(entry => !removed.Contains(entry.UserId)).ToList();
            row.Results = JsonDefaults.Serialize(MatchScoring.ReRank(remaining));
            row.ComputedAt = DateTime.UtcNow;
            touchedMatches.Add(row.MatchId);
            touchedTournaments.Add(row.TournamentId);
        }

        return new VoidReport(touchedMatches, touchedTournaments.ToList());
    }
}
