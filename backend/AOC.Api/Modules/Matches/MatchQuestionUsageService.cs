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
/// Columns are aliased in the naming convention the context uses — snake_case — because a
/// <c>FromSql</c> result is matched by column name, not by the order of the select list.
/// </summary>
public sealed class MatchQuestionUsageService(AOCDbContext db)
{
    public async Task<List<QuestionUsageRow>> RowsAsync(Guid matchId)
        => await db.Database
            .SqlQueryRaw<QuestionUsageRow>(
                """
                SELECT question_id AS question_id,
                       source_id AS source_id,
                       round_id AS round_id,
                       opened_at AS opened_at,
                       source AS source
                  FROM match_question_usage
                 WHERE match_id = {0}
                 ORDER BY opened_at
                """,
                matchId)
            .ToListAsync();
}
