using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Questions.Reads;

public sealed class QuestionUsageStore(AOCDbContext db)
{
    public async Task<List<QuestionUsage>> QuestionUsageAsync(string questionId)
    {
        var needle = JsonSerializer.Serialize(new[] { new { sourceId = questionId } });
        return await db.Database
            .SqlQueryRaw<QuestionUsage>(
                """
                SELECT m.id, m.tournament_id, t.name AS tournament_name, m.label,
                       m.stage_id, m.status::text
                  FROM matches m
                  JOIN tournaments t ON t.id = m.tournament_id
                 WHERE m.questions @> {0}::jsonb
                 ORDER BY m.updated_at DESC
                 LIMIT 20
                """,
                needle)
            .ToListAsync();
    }
}
