using AOC.Api.Modules.Standings;
using AOC.Domain.Gameplay;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Matches;

/// <summary>
/// Saving a match's totals, and the one case that needs more than a write: correcting a match
/// that has already finished. The table and the bracket are read from those totals, so the
/// correction and the recompute share a transaction — either the table reflects the new numbers
/// or neither change happened.
/// </summary>
public sealed class MatchResultsService(
    AOCDbContext db, MatchScoringService scoring, StandingsService standings)
{
    public async Task<MatchEntity> SaveAsync(string tournamentId, string matchId,
        List<(string UserId, int Score)> totals)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var match = await scoring.SetMatchResultsAsync(tournamentId, matchId, totals);
        if (match.Status == MatchStatus.FINISHED)
        {
            await db.SaveChangesAsync();
            await standings.RecomputeStandingsAsync(tournamentId);
        }
        await transaction.CommitAsync();
        return match;
    }
}
