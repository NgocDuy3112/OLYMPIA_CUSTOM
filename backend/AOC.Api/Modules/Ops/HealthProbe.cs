using System.Diagnostics;
using Livekit.Server.Sdk.Dotnet;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Media;
using AOC.Infrastructure.Rtc;

namespace AOC.Api.Modules.Ops;

/// <summary>One dependency as the health probe saw it on this run.</summary>
public sealed record HealthCheckResult(string Name, bool Ok, bool Critical, string Detail, long Ms);

/// <summary>
/// The answer of one probe run: which dependencies are up, and whether the ones the show cannot
/// run without are among the healthy. <c>Ok</c> is about critical checks only — a stale backup
/// is worth telling someone about, but it must not make the container look dead.
/// </summary>
public sealed record HealthReport(bool Ok, DateTime At, List<HealthCheckResult> Checks)
{
    public string Signature() =>
        string.Join(",", Checks.Where(c => !c.Ok).Select(c => c.Name).OrderBy(n => n, StringComparer.Ordinal));
}

/// <summary>
/// Probes the pieces a match needs: the database, the bucket (and how fresh the nightly dump in
/// it is), LiveKit and the Discord bot. Every call is bounded so a hung dependency fails the
/// probe instead of hanging the HTTP request or the watcher that runs it on a timer.
/// </summary>
public sealed class HealthProbe(AOCDbContext db, ILogger<HealthProbe> logger)
{
    private static readonly TimeSpan BackupMaxAge = TimeSpan.FromHours(26);
    private static readonly TimeSpan StepTimeout = TimeSpan.FromSeconds(4);

    /// <summary>Test seam for the LiveKit ping, mirroring <see cref="MediaStorage.ObjectList"/>.</summary>
    public static Func<CancellationToken, Task>? LivekitPing { get; set; }

    public async Task<HealthReport> ProbeAsync(CancellationToken token)
    {
        var database = TimedAsync("database", critical: true, async step =>
            await db.Database.CanConnectAsync(step) ? "connected" : "connection refused", token);
        var storage = StorageChecksAsync(token);
        var livekit = TimedAsync("livekit", critical: true, LivekitAsync, token);

        await Task.WhenAll(database, storage, livekit);

        var (storageCheck, backupsCheck) = await storage;
        var checks = new List<HealthCheckResult>
        {
            await database,
            storageCheck,
            backupsCheck,
            await livekit,
            DiscordBot()
        };

        var ok = checks.Where(c => c.Critical).All(c => c.Ok);
        return new HealthReport(ok, DateTime.UtcNow, checks);
    }

    private async Task<(HealthCheckResult Storage, HealthCheckResult Backups)> StorageChecksAsync(
        CancellationToken token)
    {
        var watch = Stopwatch.StartNew();
        try
        {
            if (!AppConfig.Instance.S3.Configured && MediaStorage.ObjectList is null)
                throw new InvalidOperationException("not configured (S3_BUCKET)");

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(StepTimeout);
            var objects = await MediaStorage.ListAsync("backups/", 1000, timeout.Token);
            var ms = watch.ElapsedMilliseconds;
            var newest = objects.Count == 0 ? (DateTime?)null : objects.Max(o => o.LastModifiedUtc);
            if (newest is null)
                return (
                    new HealthCheckResult("storage", true, true, $"bucket reachable, {ms} ms", ms),
                    new HealthCheckResult("backups", false, false, "no backup in backups/ yet", ms));
            var age = DateTime.UtcNow - newest.Value;
            var fresh = age <= BackupMaxAge;
            return (
                new HealthCheckResult("storage", true, true, $"bucket reachable, {ms} ms", ms),
                new HealthCheckResult(
                    "backups", fresh, false,
                    $"{objects.Count} backup(s), newest {age.TotalHours:F1}h old", ms));
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !token.IsCancellationRequested)
        {
            if (token.IsCancellationRequested) throw;
            var detail = ex is OperationCanceledException ? "timed out" : Short(ex);
            if (ex is not OperationCanceledException) logger.LogDebug(ex, "health probe: storage failed");
            var ms = watch.ElapsedMilliseconds;
            return (
                new HealthCheckResult("storage", false, true, detail, ms),
                new HealthCheckResult("backups", false, false, "unknown — storage unreachable", ms));
        }
    }

    private static async Task<string> LivekitAsync(CancellationToken token)
    {
        var livekit = AppConfig.Instance.Livekit;
        if (!livekit.Configured) throw new InvalidOperationException("not configured");

        if (LivekitPing is not null)
        {
            await LivekitPing(token).WaitAsync(token);
            return "reachable";
        }

        var client = LivekitRoom.Client(livekit);
        var rooms = await client.ListRooms(new ListRoomsRequest()).WaitAsync(token);
        return $"reachable, {rooms.Rooms.Count} room(s)";
    }

    private static HealthCheckResult DiscordBot()
    {
        var options = AppConfig.Instance.DiscordBot;
        return options.Configured
            ? new HealthCheckResult("discord_bot", true, false, "configured", 0)
            : new HealthCheckResult("discord_bot", false, false, "not configured", 0);
    }

    private async Task<HealthCheckResult> TimedAsync(
        string name, bool critical, Func<CancellationToken, Task<string>> step, CancellationToken token)
    {
        var watch = Stopwatch.StartNew();
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(StepTimeout);
        try
        {
            var detail = await step(timeout.Token);
            return new HealthCheckResult(name, true, critical, detail, watch.ElapsedMilliseconds);
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested)
        {
            return new HealthCheckResult(name, false, critical, "timed out", watch.ElapsedMilliseconds);
        }
        catch (Exception ex)
        {
            if (token.IsCancellationRequested) throw;
            logger.LogDebug(ex, "health probe: {Check} failed", name);
            return new HealthCheckResult(name, false, critical, Short(ex), watch.ElapsedMilliseconds);
        }
    }

    private static string Short(Exception ex)
    {
        var text = ex.InnerException?.Message ?? ex.Message;
        text = text.ReplaceLineEndings(" ").Trim();
        return text.Length <= 160 ? text : text[..157] + "…";
    }
}
