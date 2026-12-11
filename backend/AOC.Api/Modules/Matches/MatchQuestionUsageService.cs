using Microsoft.EntityFrameworkCore;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Matches;

public sealed record QuestionUsageRow(
    Guid QuestionId,
    Guid? SourceId,
    string RoundId,
    DateTime OpenedAt,
    string Source);

/// <summary>
/// Reads the questions a match has put into play. Rows are written by the live writer as they
/// open; a match played before that existed was backfilled from answers and pick events.
/// </summary>
public sealed class MatchQuestionUsageService(AOCDbContext db)
{
    public async Task<List<QuestionUsageRow>> RowsAsync(Guid matchId)
        => await db.Database
            .SqlQueryRaw<QuestionUsageRow>(
                """
                SELECT question_id AS "QuestionId", source_id AS "SourceId", round_id AS "RoundId",
                       opened_at AS "OpenedAt", source AS "Source"
                  FROM match_question_usage
                 WHERE match_id = {0}
                 ORDER BY opened_at
                """,
                matchId)
            .ToListAsync();
}
