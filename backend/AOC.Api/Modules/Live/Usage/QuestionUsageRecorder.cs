using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Live;

/// <summary>
/// Writes the questions a round has put into play into <c>match_question_usage</c>, once per
/// question. It rides on the live write, so the row lands inside the same transaction as the
/// state that produced it: a question can never appear as used for a write that was refused.
/// The first open time wins, and a backfilled row is never overwritten.
/// </summary>
public sealed class QuestionUsageRecorder(AOCDbContext db, Guid matchId)
{
    private MatchQuestionIndex? index;

    public async Task RecordAsync(string roundId, JsonElement state)
    {
        var match = await IndexAsync();
        var keywordId = roundId == "giai-ma" ? match.KeywordQuestionId : null;
        var ids = LiveQuestionUsage.InPlay(roundId, state, keywordId);
        if (ids.Count == 0) return;

        var questions = ids.Select(id => Guid.Parse(id)).ToArray();
        var sources = ids.Select(id => match.SourceOf(id)).ToArray();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO match_question_usage (match_id, question_id, round_id, source_id, opened_at, source)
            SELECT {matchId}, row.question_id, {roundId}, row.source_id, now(), 'live'
              FROM unnest({questions}::uuid[], {sources}::uuid[]) AS row(question_id, source_id)
            ON CONFLICT (match_id, question_id) DO NOTHING
            """);
    }

    private async Task<MatchQuestionIndex> IndexAsync()
    {
        if (index is not null) return index;
        var questions = await db.Matches.AsNoTracking()
            .Where(match => match.Id == matchId)
            .Select(match => match.Questions)
            .FirstOrDefaultAsync();
        index = MatchQuestionIndex.Of(questions);
        return index;
    }

    private sealed class MatchQuestionIndex(Dictionary<string, string> sources, string? keyword)
    {
        public string? KeywordQuestionId => keyword;

        public Guid? SourceOf(string questionId)
            => sources.TryGetValue(questionId, out var source) && Guid.TryParse(source, out var id)
                ? id
                : null;

        public static MatchQuestionIndex Of(JsonElement questions)
        {
            var sources = new Dictionary<string, string>(StringComparer.Ordinal);
            string? keyword = null;
            if (questions.ValueKind != JsonValueKind.Array) return new MatchQuestionIndex(sources, null);

            foreach (var question in questions.EnumerateArray())
            {
                if (!question.TryGetProperty("_id", out var id) || id.GetString() is not { } questionId) continue;
                if (question.TryGetProperty("sourceId", out var source) && source.GetString() is { } sourceId)
                    sources[questionId] = sourceId;
                if (keyword is not null) continue;
                if (!question.TryGetProperty("kind", out var kind)) continue;
                if (kind.GetString() == "KEYWORD") keyword = questionId;
            }
            return new MatchQuestionIndex(sources, keyword);
        }
    }
}
