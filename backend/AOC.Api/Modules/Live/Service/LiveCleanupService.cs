using Microsoft.EntityFrameworkCore;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Live;

/// <summary>
/// A finished match's live row is still what the wall and the desk read while the room empties,
/// so the transition to FINISHED leaves it alone. Once the grace window has passed nothing reads
/// it again — the results live in <c>match_results</c> — and its state/archive JSON would sit in
/// the table forever. This sweep removes those rows, and the ones left behind by matches that
/// finished before the sweep existed.
/// </summary>
public sealed record LiveCleanupOptions(TimeSpan Grace, TimeSpan Interval)
{
    public static LiveCleanupOptions Default { get; } = new(TimeSpan.FromHours(1), TimeSpan.FromHours(6));
}

public sealed class LiveCleanupService(
    IServiceScopeFactory scopes,
    LiveCleanupOptions options,
    ILogger<LiveCleanupService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await SweepAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "live row cleanup sweep failed");
            }

            try
            {
                await Task.Delay(options.Interval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    public async Task<int> SweepAsync(CancellationToken token)
    {
        var cutoff = DateTime.UtcNow - options.Grace;
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AOCDbContext>();

        var removed = await db.MatchLive
            .Where(l => l.UpdatedAt < cutoff
                && db.Matches.Any(m => m.Id == l.MatchId && m.Status == MatchStatus.FINISHED))
            .ExecuteDeleteAsync(token);

        if (removed > 0)
            logger.LogInformation("live cleanup removed {Rows} row(s) of finished matches", removed);
        return removed;
    }
}
