using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Modules.Ops;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Media;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class OpsTests
{
    private static HealthProbe ProbeFor(AOCDbContext db)
        => new(db, NullLogger<HealthProbe>.Instance);

    private static async Task<HealthReport> ProbeWithAsync(
        AOCDbContext db, List<MediaStorage.StoredObjectInfo> backups, bool livekitOk,
        string? marker = null)
    {
        var previousList = MediaStorage.ObjectList;
        var previousRead = MediaStorage.ObjectRead;
        var previousPing = HealthProbe.LivekitPing;
        MediaStorage.ObjectList = (_, _) => Task.FromResult(backups);
        MediaStorage.ObjectRead = _ => Task.FromResult(marker);
        HealthProbe.LivekitPing = livekitOk
            ? _ => Task.CompletedTask
            : _ => throw new InvalidOperationException("livekit refused");
        try
        {
            await AuthTestDb.EnsureSchemaAsync();
            return await ProbeFor(db).ProbeAsync(CancellationToken.None);
        }
        finally
        {
            MediaStorage.ObjectList = previousList;
            MediaStorage.ObjectRead = previousRead;
            HealthProbe.LivekitPing = previousPing;
        }
    }

    [DbFact]
    public async Task A_fresh_backup_and_a_reachable_livekit_keep_the_report_ok()
    {
        var db = AuthTestDb.OpenDb();
        var report = await ProbeWithAsync(db,
            [new("backups/pg_dump_now.sql.gz", DateTime.UtcNow.AddHours(-2), 1024)], livekitOk: true);

        Assert.True(report.Ok);
        Assert.Contains(report.Checks, c => c.Name == "backups" && c.Ok);
        Assert.Contains(report.Checks, c => c.Name == "livekit" && c.Ok);
        Assert.DoesNotContain("backups", report.Signature());
        Assert.DoesNotContain("livekit", report.Signature());
        Assert.DoesNotContain("storage", report.Signature());
    }

    [DbFact]
    public async Task A_stale_backup_is_reported_without_making_the_system_unhealthy()
    {
        var db = AuthTestDb.OpenDb();
        var report = await ProbeWithAsync(db,
            [new("backups/pg_dump_old.sql.gz", DateTime.UtcNow.AddHours(-40), 1024)], livekitOk: true);

        Assert.True(report.Ok);
        Assert.Contains(report.Checks, c => c.Name == "backups" && !c.Ok && !c.Critical);
        Assert.Contains("backups", report.Signature());
    }

    [DbFact]
    public async Task An_unreachable_livekit_is_critical()
    {
        var db = AuthTestDb.OpenDb();
        var report = await ProbeWithAsync(db,
            [new("backups/pg_dump_now.sql.gz", DateTime.UtcNow.AddHours(-1), 1024)], livekitOk: false);

        Assert.False(report.Ok);
        Assert.Contains(report.Checks, c => c.Name == "livekit" && !c.Ok && c.Critical);
    }

    [DbFact]
    public async Task A_failed_run_marker_is_reported_without_waiting_a_day()
    {
        var db = AuthTestDb.OpenDb();
        var fresh = new MediaStorage.StoredObjectInfo(
            "backups/pg_dump_now.sql.gz", DateTime.UtcNow.AddHours(-1), 1024);
        var report = await ProbeWithAsync(db, [fresh], livekitOk: true,
            marker: """{"ok":false,"at":"2026-11-26T19:00:00Z","file":"","error":"exit 1"}""");

        var run = report.Checks.Single(c => c.Name == "backup_run");
        Assert.False(run.Ok);
        Assert.False(run.Critical);
        Assert.Contains("last run failed", run.Detail);
        Assert.Contains("backup_run", report.Signature());
    }

    [DbFact]
    public async Task A_good_marker_names_the_file_and_the_restore_check()
    {
        var db = AuthTestDb.OpenDb();
        var fresh = new MediaStorage.StoredObjectInfo(
            "backups/pg_dump_now.sql.gz", DateTime.UtcNow.AddHours(-1), 1024);
        var at = DateTime.UtcNow.AddMinutes(-5).ToString("yyyy-MM-ddTHH:mm:ssZ");
        var report = await ProbeWithAsync(db, [fresh], livekitOk: true,
            marker: $$"""{"ok":true,"at":"{{at}}","file":"pg_dump_now.sql.gz","verify":"ok"}""");

        var run = report.Checks.Single(c => c.Name == "backup_run");
        Assert.True(run.Ok);
        Assert.Contains("pg_dump_now.sql.gz", run.Detail);
        Assert.Contains("restore verified", run.Detail);
    }

    [DbFact]
    public async Task The_marker_object_is_not_counted_as_a_backup()
    {
        var db = AuthTestDb.OpenDb();
        var fresh = new MediaStorage.StoredObjectInfo(
            "backups/pg_dump_now.sql.gz", DateTime.UtcNow.AddHours(-1), 1024);
        var marker = new MediaStorage.StoredObjectInfo(
            "backups/last_run.json", DateTime.UtcNow, 120);
        var report = await ProbeWithAsync(db, [fresh, marker], livekitOk: true);

        var backups = report.Checks.Single(c => c.Name == "backups");
        Assert.Contains("1 backup(s)", backups.Detail);
        Assert.Equal("backups/pg_dump_now.sql.gz", report.NewestBackupKey);
    }

    private sealed record Sent(string Content);

    private static (OpsWatchService Service, List<Sent> Sent) WatcherFor(AOCDbContext db)
    {
        var services = new ServiceCollection();
        services.AddSingleton(db);
        services.AddScoped<HealthProbe>();
        var provider = services.BuildServiceProvider();
        var sent = new List<Sent>();
        var service = new OpsWatchService(
            provider.GetRequiredService<IServiceScopeFactory>(),
            new OpsWatchOptions(TimeSpan.FromMinutes(5)),
            NullLogger<OpsWatchService>.Instance,
            (content, _) =>
            {
                sent.Add(new Sent(content));
                return Task.CompletedTask;
            });
        return (service, sent);
    }

    private static HealthReport ReportOf(bool ok, params HealthCheckResult[] checks)
        => new(ok, DateTime.UtcNow, checks.ToList());

    [Fact]
    public async Task A_new_dump_is_announced_once()
    {
        using var db = AuthTestDb.OpenDb();
        var (service, sent) = WatcherFor(db);
        var healthy = new HealthReport(true, DateTime.UtcNow,
            [new("database", true, true, "connected", 1)],
            "backups/pg_dump_a.sql.gz", DateTime.UtcNow.AddHours(-2));

        await service.NotifyAsync(healthy, CancellationToken.None);
        await service.NotifyAsync(healthy, CancellationToken.None);
        var newer = healthy with { NewestBackupKey = "backups/pg_dump_b.sql.gz" };
        await service.NotifyAsync(newer, CancellationToken.None);

        var backupNews = sent.Where(m => m.Content.Contains("Backup mới")).ToList();
        Assert.Equal(2, backupNews.Count);
        Assert.Contains("pg_dump_a.sql.gz", backupNews[0].Content);
        Assert.Contains("pg_dump_b.sql.gz", backupNews[1].Content);
    }

    [Fact]
    public async Task The_watcher_posts_once_per_change_and_again_when_it_recovers()
    {
        using var db = AuthTestDb.OpenDb();
        var (service, sent) = WatcherFor(db);
        var broken = ReportOf(false,
            new("database", true, true, "connected", 1),
            new("livekit", false, true, "timed out", 4000));
        var healthy = ReportOf(true,
            new("database", true, true, "connected", 1),
            new("livekit", true, true, "reachable", 20));

        Assert.True(await service.NotifyAsync(broken, CancellationToken.None));
        Assert.False(await service.NotifyAsync(broken, CancellationToken.None));
        Assert.True(await service.NotifyAsync(healthy, CancellationToken.None));
        Assert.False(await service.NotifyAsync(healthy, CancellationToken.None));

        Assert.Equal(2, sent.Count);
        Assert.Contains("livekit", sent[0].Content);
        Assert.Contains("ổn định", sent[1].Content);
    }
}
