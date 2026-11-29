using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Live;

public sealed record MatchLogQuestionRef(string RoundId, int Order, string Text);

/// <summary>One row of the match log, identical for the GET endpoint and the
/// <c>match_log</c> WebSocket frame. Never carries raw user ids — identities are
/// resolved to display names before the entry leaves the server.</summary>
public sealed record MatchLogItem(
    string Id,
    string Source,
    string Action,
    DateTime At,
    string? ActorName,
    string? TargetName,
    MatchLogQuestionRef? QuestionRef,
    JsonElement? Details);

public static class MatchLogEntry
{
    public const string DeletedUserName = "Người dùng đã xóa";
    public const string AuditSource = "audit";
    public const string EventSource = "match_event";
    public const int QuestionTextMax = 60;

    private const string QuestionValueKey = "questionId";

    /// <summary>JSON keys whose values are user ids (matches the shapes written by
    /// LiveAction.Describe, MatchEvent payloads, DraftAuditStore and the seat/tie-break
    /// audits).</summary>
    private static readonly string[] UserValueKeys =
        ["playerId", "userId", "targetId", "actorId", "answerer", "buzzer",
         "seatEjected", "seatClaimed", "players"];

    public sealed record Resolution(MatchEntity Match, Dictionary<Guid, string> Names);

    public static async Task<Resolution> LoadAsync(AOCDbContext db, Guid matchId, IEnumerable<Guid> userIds)
    {
        var match = await db.Matches.AsNoTracking().FirstOrDefaultAsync(m => m.Id == matchId)
            ?? throw new InvalidOperationException(
                $"match {matchId} is gone before its log entry could be built");
        return new Resolution(match, await NamesAsync(db, userIds));
    }

    public static async Task<Dictionary<Guid, string>> NamesAsync(AOCDbContext db, IEnumerable<Guid> userIds)
    {
        var wanted = userIds.Where(id => id != Guid.Empty).Distinct().ToList();
        if (wanted.Count == 0) return [];
        return await db.Users.AsNoTracking()
            .Where(u => wanted.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.DisplayName);
    }

    public static string NameOf(IReadOnlyDictionary<Guid, string> names, Guid id)
        => names.TryGetValue(id, out var name) ? name : DeletedUserName;

    public static void CollectUserIds(JsonElement? details, HashSet<Guid> ids)
    {
        if (details is not { } raw) return;
        switch (raw.ValueKind)
        {
            case JsonValueKind.Object:
                foreach (var property in raw.EnumerateObject())
                {
                    if (UserValueKeys.Contains(property.Name))
                    {
                        CollectUserIdValue(property.Value, ids);
                        continue;
                    }
                    CollectUserIds(property.Value, ids);
                }
                break;
            case JsonValueKind.Array:
                foreach (var item in raw.EnumerateArray()) CollectUserIds(item, ids);
                break;
        }
    }

    private static void CollectUserIdValue(JsonElement value, HashSet<Guid> ids)
    {
        switch (value.ValueKind)
        {
            case JsonValueKind.String:
                if (Guid.TryParse(value.GetString(), out var userId)) ids.Add(userId);
                break;
            case JsonValueKind.Array:
                foreach (var item in value.EnumerateArray()) CollectUserIdValue(item, ids);
                break;
        }
    }

    public static MatchLogQuestionRef? QuestionRefOf(MatchEntity match, Guid? questionId)
    {
        if (questionId is not { } wanted) return null;
        var questions = match.QuestionsList;
        var question = questions.FirstOrDefault(q => Guid.TryParse(q.Id, out var id) && id == wanted);
        if (question is null) return null;

        var order = 1;
        foreach (var candidate in questions.Where(q => q.RoundId == question.RoundId).OrderBy(q => q.Position))
        {
            if (candidate.Id == question.Id) break;
            order++;
        }

        var text = question.QuestionText;
        if (text.Length > QuestionTextMax) text = text[..QuestionTextMax] + "…";
        return new MatchLogQuestionRef(question.RoundId, order, text);
    }

    public static MatchLogItem AuditItem(Resolution res, AuditEventEntity row)
        => AuditCore(res, row.Id, row.Action, row.ActorId, row.TargetId, row.Details, row.CreatedAt);

    public static MatchLogItem EventItem(Resolution res, MatchEventEntity row)
    {
        var details = Scrub(row.Payload, res.Names, out var payloadUsers, out _);
        var actorName = row.UserId == Guid.Empty ? null : NameOf(res.Names, row.UserId);
        var targetName = payloadUsers.Count > 0 ? NameOf(res.Names, payloadUsers[0]) : null;
        return new MatchLogItem($"event:{row.Id}", EventSource, row.Kind.ToString(), row.At,
            actorName, targetName, QuestionRefOf(res.Match, row.QuestionId), details);
    }

    public static async Task<List<MatchLogItem>> FromAuditAsync(
        AOCDbContext db, Guid matchId, AuditRecord record)
    {
        var userIds = new HashSet<Guid>();
        if (record.ActorId is { } actor) userIds.Add(actor);
        if (record.TargetId is { } target) userIds.Add(target);
        CollectUserIds(record.Details, userIds);

        var res = await LoadAsync(db, matchId, userIds);
        return
        [
            AuditCore(res, record.Id, record.Action, record.ActorId, record.TargetId,
                record.Details, record.CreatedAt)
        ];
    }

    public static async Task<List<MatchLogItem>> FromEventsAsync(
        AOCDbContext db, Guid matchId, IReadOnlyList<MatchEventEntity> events)
    {
        var userIds = new HashSet<Guid>();
        foreach (var row in events)
        {
            userIds.Add(row.UserId);
            CollectUserIds(row.Payload, userIds);
        }

        var res = await LoadAsync(db, matchId, userIds);
        return events.Select(row => EventItem(res, row)).ToList();
    }

    private static MatchLogItem AuditCore(
        Resolution res, Guid id, string action, Guid? actorId, Guid? targetId,
        JsonElement? details, DateTime at)
    {
        var scrubbed = Scrub(details, res.Names, out var detailUsers, out var questionId);
        var actorName = actorId is { } actor ? NameOf(res.Names, actor) : null;
        Guid? target = targetId ?? (detailUsers.Count > 0 ? detailUsers[0] : null);
        var targetName = target is { } hit ? NameOf(res.Names, hit) : null;
        return new MatchLogItem($"audit:{id}", AuditSource, action, at,
            actorName, targetName, QuestionRefOf(res.Match, questionId), scrubbed);
    }

    /// <summary>Rewrites every user-id value under a known identity key to its display
    /// name (falling back to <see cref="DeletedUserName"/>), and reports which user ids
    /// the payload referenced, in document order.</summary>
    private static JsonElement? Scrub(
        JsonElement? details, IReadOnlyDictionary<Guid, string> names,
        out List<Guid> userIds, out Guid? questionId)
    {
        userIds = [];
        questionId = null;
        if (details is not { } raw) return null;
        if (raw.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null) return null;

        var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer))
            WriteScrubbed(writer, raw, names, userIds, ref questionId);
        return JsonDocument.Parse(buffer.ToArray()).RootElement.Clone();
    }

    private static void WriteScrubbed(
        Utf8JsonWriter writer, JsonElement raw, IReadOnlyDictionary<Guid, string> names,
        List<Guid> userIds, ref Guid? questionId)
    {
        switch (raw.ValueKind)
        {
            case JsonValueKind.Object:
                writer.WriteStartObject();
                foreach (var property in raw.EnumerateObject())
                {
                    writer.WritePropertyName(property.Name);
                    if (UserValueKeys.Contains(property.Name)
                        && WriteScrubbedUser(writer, property.Value, names, userIds))
                        continue;
                    if (property.Value.ValueKind == JsonValueKind.String
                        && property.Name == QuestionValueKey && questionId is null
                        && Guid.TryParse(property.Value.GetString(), out var parsed))
                        questionId = parsed;
                    WriteScrubbed(writer, property.Value, names, userIds, ref questionId);
                }
                writer.WriteEndObject();
                break;

            case JsonValueKind.Array:
                writer.WriteStartArray();
                foreach (var item in raw.EnumerateArray())
                    WriteScrubbed(writer, item, names, userIds, ref questionId);
                writer.WriteEndArray();
                break;

            default:
                raw.WriteTo(writer);
                break;
        }
    }

    /// <summary>Writes a user-id value (single guid or list of guids) as display names.
    /// Returns false when the value is not a user id at all (e.g. a boolean flag).</summary>
    private static bool WriteScrubbedUser(
        Utf8JsonWriter writer, JsonElement value, IReadOnlyDictionary<Guid, string> names,
        List<Guid> userIds)
    {
        switch (value.ValueKind)
        {
            case JsonValueKind.String:
                if (!Guid.TryParse(value.GetString(), out var userId)) return false;
                userIds.Add(userId);
                writer.WriteStringValue(NameOf(names, userId));
                return true;
            case JsonValueKind.Array:
                writer.WriteStartArray();
                foreach (var item in value.EnumerateArray())
                    WriteScrubbedUser(writer, item, names, userIds);
                writer.WriteEndArray();
                return true;
            default:
                return false;
        }
    }
}
