using System.Globalization;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Live;

public sealed record MatchLogQuery(int Limit, DateTime? Before)
{
    public const int DefaultLimit = 50;
    public const int MaxLimit = 200;

    public static MatchLogQuery From(IReadOnlyDictionary<string, string?> query)
    {
        var rawLimit = query.GetValueOrDefault("limit");
        var limit = DefaultLimit;
        if (rawLimit is not null and not "")
        {
            if (!rawLimit.All(char.IsDigit))
                throw new PaginationError("limit must be a non-negative integer");
            if (!int.TryParse(rawLimit, out limit))
                throw new PaginationError("limit must fit in a 32-bit integer");
        }
        if (limit < 1 || limit > MaxLimit)
            throw new PaginationError($"limit must be between 1 and {MaxLimit}");

        DateTime? before = null;
        var rawBefore = query.GetValueOrDefault("before");
        if (rawBefore is not null and not "")
        {
            if (!DateTimeOffset.TryParse(rawBefore, CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal, out var parsed))
                throw new PaginationError("before must be an ISO-8601 timestamp");
            before = parsed.UtcDateTime;
        }

        return new MatchLogQuery(limit, before);
    }
}

public sealed record MatchLogResponse(List<MatchLogItem> Items, bool HasMore);

public sealed class MatchAuditLogService(AOCDbContext db)
{
    public async Task<MatchLogResponse> ListAsync(Guid matchId, Guid actorId, int limit, DateTime? before)
    {
        var match = await db.Matches.AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == matchId && m.DeletedAt == null)
            ?? throw ApiException.NotFound("match not found");

        // Read-only claim: the same predicate as ClaimControlAsync, but a GET must never
        // write — no stealing and no renewing the controller lease here (reviewer amendment).
        if (!MatchControl.CanHold(
                match.ControllerId, match.ControllerHeartbeatAt, actorId,
                takeover: false, DateTime.UtcNow))
        {
            var holderName = await db.Users.AsNoTracking()
                .Where(u => u.Id == match.ControllerId)
                .Select(u => u.DisplayName)
                .FirstOrDefaultAsync();
            throw ApiException.Conflict($"match is controlled by {holderName ?? "another operator"}");
        }

        var audits = await db.AuditEvents.AsNoTracking()
            .Where(e => e.MatchId == matchId && (before == null || e.CreatedAt < before))
            .OrderByDescending(e => e.CreatedAt)
            .ThenByDescending(e => e.Id)
            .Take(limit + 1)
            .ToListAsync();
        var events = await db.MatchEvents.AsNoTracking()
            .Where(e => e.MatchId == matchId && (before == null || e.At < before))
            .OrderByDescending(e => e.At)
            .ThenByDescending(e => e.Id)
            .Take(limit + 1)
            .ToListAsync();

        var userIds = new HashSet<Guid>();
        foreach (var row in audits)
        {
            if (row.ActorId is { } actor) userIds.Add(actor);
            if (row.TargetId is { } target) userIds.Add(target);
            MatchLogEntry.CollectUserIds(row.Details, userIds);
        }
        foreach (var row in events)
        {
            userIds.Add(row.UserId);
            MatchLogEntry.CollectUserIds(row.Payload, userIds);
        }

        var resolution = new MatchLogEntry.Resolution(match, await MatchLogEntry.NamesAsync(db, userIds));

        // Merge both sources, newest first; ties break on id so the order is stable
        // (and identical to the per-source queries above).
        var merged = audits
            .Select(row => (Item: MatchLogEntry.AuditItem(resolution, row), Id: row.Id, At: row.CreatedAt))
            .Concat(events.Select(row => (Item: MatchLogEntry.EventItem(resolution, row), Id: row.Id, At: row.At)))
            .OrderByDescending(entry => entry.At)
            .ThenByDescending(entry => entry.Id)
            .Select(entry => entry.Item)
            .ToList();

        return new MatchLogResponse(merged.Take(limit).ToList(), merged.Count > limit);
    }
}
