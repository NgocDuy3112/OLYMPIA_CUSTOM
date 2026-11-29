using AOC.Api.Modules.Live;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Data;

namespace AOC.Api.Realtime;

/// <summary>Forwards every match-scoped audit row to the console log stream of its own
/// match — the same observer pattern as <see cref="AuditStreamRegistry"/>, but the frame
/// only reaches the subscribers of that one match. Fires after the audit write, so the
/// entry carries the persisted id and timestamp and can be deduped against the GET.</summary>
public sealed class MatchLogObserver(
    MatchHubRegistry hub,
    IServiceScopeFactory scopes) : IAuditObserver
{
    public async Task OnAuditWrittenAsync(AuditRecord record)
    {
        if (record.MatchId is not { } matchId) return;
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AOCDbContext>();
        await hub.PublishLogAsync(matchId.ToString(),
            () => MatchLogEntry.FromAuditAsync(db, matchId, record));
    }
}
