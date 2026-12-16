using System.Diagnostics;
using System.Text.Json;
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
public sealed record HealthReport(
    bool Ok,
    DateTime At,
    List<HealthCheckResult> Checks,
    string? NewestBackupKey = null,
    DateTime? NewestBackupAt = null)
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

        var (storageChecks, newestKey, newestAt) = await storage;
        var checks = new List<HealthCheckResult>
        {
            await database,
            storageChecks.Storage,
            storageChecks.Backups,
            storageChecks.Run,
            await livekit,
            DiscordBot()
        };

        var ok = checks.Where(c => c.Critical).All(c => c.Ok);
        return new HealthReport(ok, DateTime.UtcNow, checks, newestKey, newestAt);
    }

    private async Task<(StorageChecks Checks, string? NewestKey, DateTime? NewestAt)> StorageChecksAsync(
        CancellationToken token)
    {
        var watch = Stopwatch.StartNew();
        try
        {
            if (!AppConfig.Instance.S3.Configured && MediaStorage.ObjectList is null)
                throw new InvalidOperationException("not configured (S3_BUCKET)");

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(StepTimeout);
            var listed = await MediaStorage.ListAsync("backups/", 1000, timeout.Token);
            var objects = listed.Where(o => !IsRunMarker(o.Key)).ToList();
            var ms = watch.ElapsedMilliseconds;
            var newest = objects.Count == 0 ? null : objects.MaxBy(o => o.LastModifiedUtc);
            var storage = new HealthCheckResult("storage", true, true, $"bucket reachable, {ms} ms", ms);
            var run = await RunMarkerCheckAsync(timeout.Token, ms);

            if (newest is null)
                return (new StorageChecks(
                    storage,
                    new HealthCheckResult("backups", false, false, "no backup in backups/ yet", ms),
                    run), null, null);

            var age = DateTime.UtcNow - newest.LastModifiedUtc;
            var fresh = age <= BackupMaxAge;
            var backups = new HealthCheckResult(
                "backups", fresh, false,
                $"{objects.Count} backup(s), newest {age.TotalHours:F1}h old ({newest.Key})", ms);
            return (new StorageChecks(storage, backups, run), newest.Key, newest.LastModifiedUtc);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !token.IsCancellationRequested)
        {
            if (token.IsCancellationRequested) throw;
            var detail = ex is OperationCanceledException ? "timed out" : Short(ex);
            if (ex is not OperationCanceledException) logger.LogDebug(ex, "health probe: storage failed");
            var ms = watch.ElapsedMilliseconds;
            return (new StorageChecks(
                new HealthCheckResult("storage", false, true, detail, ms),
                new HealthCheckResult("backups", false, false, "unknown — storage unreachable", ms),
                new HealthCheckResult("backup_run", false, false, "unknown — storage unreachable", ms)),
                null, null);
        }
    }

    private sealed record StorageChecks(
        HealthCheckResult Storage, HealthCheckResult Backups, HealthCheckResult Run);

    private const string RunMarkerKey = "backups/last_run.json";

    private static bool IsRunMarker(string key)
        => key.EndsWith("/last_run.json", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// The backup job writes <c>backups/last_run.json</c> at the end of every run, failed or
    /// not, so a dump that failed two minutes ago is already visible here — the freshness check
    /// alone would wait a day to notice. A box whose job predates the marker simply has none.
    /// </summary>
    private static async Task<HealthCheckResult> RunMarkerCheckAsync(
        CancellationToken token, long elapsedMs)
    {
        string? raw;
        try
        {
            raw = await MediaStorage.ReadTextAsync(RunMarkerKey, token);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !token.IsCancellationRequested)
        {
            return new HealthCheckResult("backup_run", false, false, $"marker unreadable: {Short(ex)}", elapsedMs);
        }
        if (string.IsNullOrWhiteSpace(raw))
            return new HealthCheckResult("backup_run", true, false, "no run marker yet", elapsedMs);

        try
        {
            using var doc = JsonDocument.Parse(raw);
            var root = doc.RootElement;
            var ok = root.TryGetProperty("ok", out var okEl) && okEl.ValueKind == JsonValueKind.True;
            var file = root.TryGetProperty("file", out var f) && f.ValueKind == JsonValueKind.String
                ? f.GetString() ?? ""
                : "";
            var verify = root.TryGetProperty("verify", out var v) && v.ValueKind == JsonValueKind.String
                ? v.GetString() ?? ""
                : "";
            var error = root.TryGetProperty("error", out var e) && e.ValueKind == JsonValueKind.String
                ? e.GetString() ?? ""
                : "";
            var at = root.TryGetProperty("at", out var atEl) && atEl.ValueKind == JsonValueKind.String
                && atEl.TryGetDateTime(out var parsed)
                ? parsed.ToUniversalTime()
                : (DateTime?)null;

            if (!ok)
                return new HealthCheckResult("backup_run", false, false,
                    $"last run failed{(error.Length > 0 ? $": {error}" : "")}", elapsedMs);
            if (at is { } finished && DateTime.UtcNow - finished > BackupMaxAge)
                return new HealthCheckResult("backup_run", false, false,
                    $"last run {(DateTime.UtcNow - finished).TotalHours:F1}h ago", elapsedMs);
            var suffix = verify switch
            {
                "ok" => " · restore verified",
                "failed" => " · restore check FAILED",
                _ => ""
            };
            return new HealthCheckResult("backup_run", true, false, $"{file} ok{suffix}", elapsedMs);
        }
        catch (JsonException)
        {
            return new HealthCheckResult("backup_run", false, false, "marker is not valid json", elapsedMs);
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
