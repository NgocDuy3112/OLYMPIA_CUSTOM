using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using AOC.Api.Realtime;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Live;

public sealed class DraftAuditStore(
    AOCDbContext db, ILogger<DraftAuditStore> logger, MatchHubRegistry hub)
{
    public const string Action = "answer_drafted";

    public async Task RecordReviseAsync(
        Guid matchId, string roundId, Guid questionId, Guid userId,
        string? answer, string? ip, string? userAgent)
    {
        try
        {
            var bumped = await db.Database.SqlQueryRaw<int>(
                """
                UPDATE audit_events
                   SET details = jsonb_set(coalesce(details, '{{}}'::jsonb), '{{attempts}}',
                                   to_jsonb(coalesce((details->>'attempts')::int, 0) + 1))
                 WHERE id = (
                     SELECT id FROM audit_events
                      WHERE action = {3}
                        AND match_id = {0}::uuid
                        AND details->>'questionId' = {1}::text
                        AND details->>'userId' = {2}::text
                      ORDER BY created_at DESC
                      LIMIT 1)
                RETURNING 1 AS "Value"
                """,
                matchId, questionId.ToString(), userId.ToString(), Action).ToListAsync();
            if (bumped.Count > 0) return;

            var entity = new AuditEventEntity
            {
                Action = Action,
                MatchId = matchId,
                // The line is written once with the answer as it stood: a resubmit
                // bumps `attempts` and never rewrites or re-streams the entry, so
                // the journal and the frame always say the same thing.
                Details = JsonSerializer.SerializeToElement(new
                {
                    roundId,
                    questionId,
                    userId,
                    answer,
                    attempts = 1
                }),
                Ip = ip,
                UserAgent = userAgent
            };
            db.AuditEvents.Add(entity);
            await db.SaveChangesAsync();

            // The draft row is committed — stream it to the console log of this match,
            // same fail-soft match-scoped frame as every other match-log entry. A later
            // resubmit only bumps `attempts` in place and sends no second frame.
            var record = new AuditRecord(
                entity.Id, Action, null, null, matchId,
                entity.Details, ip, userAgent, entity.CreatedAt);
            await hub.PublishLogAsync(matchId.ToString(),
                () => MatchLogEntry.FromAuditAsync(db, matchId, record));
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "draft audit write failed for match {MatchId}", matchId);
        }
    }
}
