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
        AOCDbContext db, List<MediaStorage.StoredObjectInfo> backups, bool livekitOk)
    {
        var previousList = MediaStorage.ObjectList;
        var previousPing = HealthProbe.LivekitPing;
        MediaStorage.ObjectList = (_, _) => Task.FromResult(backups);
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
