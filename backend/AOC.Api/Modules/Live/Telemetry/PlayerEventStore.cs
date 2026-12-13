using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Live;

public sealed record PlayerEventRow(
    long Seq,
    Guid UserId,
    string? RoundId,
    Guid? QuestionId,
    string Kind,
    JsonElement? Payload,
    DateTime? ClientAt,
    DateTime At);

public sealed record PlayerEventIn(
    string Kind,
    Guid? QuestionId,
    string? RoundId,
    JsonElement? Payload,
    DateTime? ClientAt);

/// <summary>
/// The contestant's own trace: drafts as they were typed, focus and visibility changes, the
/// buttons they pressed, when the live socket opened or dropped. Append-only and batched — the
/// browser sends what it buffered every couple of seconds, so a quiet match writes almost
/// nothing and a suspicious one writes enough to reconstruct what happened.
/// </summary>
public sealed class PlayerEventStore(AOCDbContext db)
{
    public const int MaxBatch = 200;
    public const int MaxPayloadChars = 2000;

    private static readonly HashSet<string> Kinds =
    [
        "draft", "submit", "focus", "blur", "visibility", "click", "ws_open", "ws_close"
    ];

    public async Task<int> AppendAsync(Guid matchId, Guid userId, IReadOnlyList<PlayerEventIn> events)
    {
        var rows = new List<MatchPlayerEventEntity>();
        foreach (var item in events.Take(MaxBatch))
        {
            if (!Kinds.Contains(item.Kind)) continue;
            rows.Add(new MatchPlayerEventEntity
            {
                MatchId = matchId,
                UserId = userId,
                RoundId = Trim(item.RoundId, 40),
                QuestionId = item.QuestionId,
                Kind = item.Kind,
                Payload = PayloadOf(item.Payload),
                ClientAt = item.ClientAt?.ToUniversalTime(),
                At = DateTime.UtcNow
            });
        }
        if (rows.Count == 0) return 0;

        db.MatchPlayerEvents.AddRange(rows);
        await db.SaveChangesAsync();
        return rows.Count;
    }

    public async Task<List<PlayerEventRow>> ReadAsync(Guid matchId, Guid? userId, Guid? questionId, int limit)
    {
        var query = db.MatchPlayerEvents.AsNoTracking().Where(row => row.MatchId == matchId);
        if (userId is { } seat) query = query.Where(row => row.UserId == seat);
        if (questionId is { } question) query = query.Where(row => row.QuestionId == question);

        return await query
            .OrderBy(row => row.Seq)
            .Take(Math.Clamp(limit, 1, 2000))
            .Select(row => new PlayerEventRow(
                row.Seq, row.UserId, row.RoundId, row.QuestionId, row.Kind, row.Payload,
                row.ClientAt, row.At))
            .ToListAsync();
    }

    public Task<int> DeleteOlderThanAsync(DateTime cutoff, int batch, CancellationToken token)
        => db.Database.ExecuteSqlAsync(
            $"""
             DELETE FROM match_player_events WHERE seq IN (
                 SELECT seq FROM match_player_events WHERE at < {cutoff} ORDER BY at LIMIT {batch}
             )
             """,
            token);

    private static string? Trim(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        return value.Length <= max ? value : value[..max];
    }

    private static JsonElement? PayloadOf(JsonElement? payload)
    {
        if (payload is not { ValueKind: not JsonValueKind.Undefined and not JsonValueKind.Null } value)
            return null;

        var text = value.GetRawText();
        if (text.Length <= MaxPayloadChars) return value;

        return JsonSerializer.SerializeToElement(
            new { truncated = true, text = text[..MaxPayloadChars] }, JsonApi.Options);
    }
}
