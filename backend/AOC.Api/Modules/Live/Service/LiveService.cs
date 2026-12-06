using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Modules.Live.TieBreak;
using AOC.Api.Modules.Matches;
using AOC.Api.Realtime;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Live;

public sealed partial class LiveService
{
    private readonly AOCDbContext db;
    private readonly LiveReader reader;
    private readonly MatchHubRegistry hub;
    private readonly MatchesService matches;
    private readonly TieBreakService tieBreak;
    private readonly ILogger<LiveService> logger;

    public LiveService(
        AOCDbContext db,
        LiveReader reader,
        MatchHubRegistry hub,
        MatchesService matches,
        TieBreakService tieBreak,
        ILogger<LiveService> logger)
    {
        this.db = db;
        this.reader = reader;
        this.hub = hub;
        this.matches = matches;
        this.tieBreak = tieBreak;
        this.logger = logger;
    }

    public async Task<MatchController?> ControllerOfAsync(Guid matchId)
    {
        var now = DateTime.UtcNow;
        var row = await db.Matches.AsNoTracking()
            .Where(m => m.Id == matchId)
            .Select(m => new { m.ControllerId, m.ControllerHeartbeatAt })
            .FirstOrDefaultAsync();
        if (row?.ControllerId is not { } holderId) return null;
        var name = await db.Users.AsNoTracking()
            .Where(u => u.Id == holderId)
            .Select(u => u.DisplayName)
            .FirstOrDefaultAsync() ?? "unknown";
        return new MatchController(holderId, name, MatchControl.IsFresh(row.ControllerHeartbeatAt, now));
    }

    public async Task<MatchController> ClaimControlAsync(MatchEntity match, Guid actorId, bool takeover)
    {
        var now = DateTime.UtcNow;
        // A stale lease keeps its seat: only the explicit takeover moves the match to
        // somebody else. The heartbeat is the only thing that decides who answers, not who
        // owns it.
        var claimed = await db.Matches
            .Where(m => m.Id == match.Id &&
                (takeover || m.ControllerId == null || m.ControllerId == actorId))
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(m => m.ControllerId, actorId)
                .SetProperty(m => m.ControllerHeartbeatAt, now));
        if (claimed == 0)
        {
            var holder = await ControllerOfAsync(match.Id);
            throw ApiException.Conflict(
                $"match is controlled by {holder?.Name ?? "another operator"}");
        }
        return (await ControllerOfAsync(match.Id))!;
    }

    public async Task<MatchController> HeartbeatAsync(Guid matchId, Guid actorId)
    {
        var now = DateTime.UtcNow;
        var beat = await db.Matches
            .Where(m => m.Id == matchId && m.ControllerId == actorId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(m => m.ControllerHeartbeatAt, now));
        if (beat == 0)
        {
            var holder = await ControllerOfAsync(matchId);
            throw ApiException.Conflict(
                $"match is controlled by {holder?.Name ?? "another operator"}");
        }
        return (await ControllerOfAsync(matchId))!;
    }

    public async Task RequireControllerAsync(MatchEntity match, Guid actorId)
    {
        await ClaimControlAsync(match, actorId, takeover: false);
    }

    public async Task<bool> IsTournamentPublicAsync(Guid tournamentId)
    {
        var row = await db.Tournaments.AsNoTracking()
            .FirstOrDefaultAsync(t => t.Id == tournamentId);
        if (row is null) return false;
        return row.Visibility == Visibility.PUBLIC;
    }
}
