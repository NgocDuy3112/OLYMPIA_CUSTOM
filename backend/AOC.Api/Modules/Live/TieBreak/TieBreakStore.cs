using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Realtime;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Live.TieBreak;

public sealed class TieBreakStore(AOCDbContext db, Guid matchId, MatchHubRegistry hub)
{
    public Task<T> Transact<T>(Func<TieBreakTx, Task<T>> fn)
        => TransactLive((_, tieBreak) => fn(tieBreak));

    public async Task<T> TransactLive<T>(Func<ILiveTx<JsonElement>, TieBreakTx, Task<T>> fn)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();

        var row = await db.MatchLive
            .FromSqlInterpolated($"SELECT * FROM match_live WHERE match_id = {matchId} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (row is null) throw new LiveNotFoundError(matchId.ToString());

        var liveTx = new PgLiveTx(db, matchId, row, []);
        var result = await fn(liveTx, new TieBreakTx(row));
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        if (liveTx.RecordedEvents.Count > 0)
            await hub.PublishLogAsync(matchId.ToString(),
                () => MatchLogEntry.FromEventsAsync(db, matchId, liveTx.RecordedEvents));
        return result;
    }
}

public sealed class TieBreakTx(MatchLiveEntity row)
{
    public int Version => row.Version;

    public TieBreakState? Load()
        => row.Tiebreak is { } raw ? raw.Deserialize<TieBreakState>(JsonApi.Options) : null;

    public void Save(TieBreakState state)
    {
        row.Tiebreak = JsonSerializer.SerializeToElement(state, JsonApi.Options);
        row.Version += 1;
        row.UpdatedAt = DateTime.UtcNow;
    }
}
