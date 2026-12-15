using System.Net.Http.Json;
using AOC.Infrastructure.Configuration;

namespace AOC.Api.Modules.Ops;

public sealed record OpsWatchOptions(TimeSpan Interval)
{
    public static OpsWatchOptions Default { get; } = new(TimeSpan.FromMinutes(5));
}

/// <summary>
/// Runs the health probe on a timer and posts to Discord when the set of failing checks
/// changes — once when something breaks, once when it comes back. Without the dedupe the same
/// dead dependency would page every five minutes and the message would stop being read.
/// </summary>
public sealed class OpsWatchService : BackgroundService
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(10) };

    private readonly IServiceScopeFactory _scopes;
    private readonly OpsWatchOptions _options;
    private readonly ILogger<OpsWatchService> _logger;
    private readonly Func<string, CancellationToken, Task> _send;
    private readonly Func<Task<bool>> _hasWebhook;

    private string? _lastSignature;

    public OpsWatchService(
        IServiceScopeFactory scopes,
        OpsWatchOptions options,
        ILogger<OpsWatchService> logger)
        : this(scopes, options, logger,
            (content, token) => PostAsync(AppConfig.Instance.DiscordLog.WebhookUrl, content, token),
            () => Task.FromResult(AppConfig.Instance.DiscordLog.WebhookUrl is not null))
    {
    }

    public OpsWatchService(
        IServiceScopeFactory scopes,
        OpsWatchOptions options,
        ILogger<OpsWatchService> logger,
        Func<string, CancellationToken, Task> send,
        Func<Task<bool>>? hasWebhook = null)
    {
        _scopes = scopes;
        _options = options;
        _logger = logger;
        _send = send;
        _hasWebhook = hasWebhook ?? (() => Task.FromResult(true));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!await _hasWebhook())
            _logger.LogInformation("ops watch: no Discord webhook; health alerts stay in the log");

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await CheckAndNotifyAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "ops watch probe failed");
            }

            try
            {
                await Task.Delay(_options.Interval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    public async Task<bool> CheckAndNotifyAsync(CancellationToken token)
    {
        using var scope = _scopes.CreateScope();
        var probe = scope.ServiceProvider.GetRequiredService<HealthProbe>();
        var report = await probe.ProbeAsync(token);
        return await NotifyAsync(report, token);
    }

    public async Task<bool> NotifyAsync(HealthReport report, CancellationToken token)
    {
        var signature = report.Signature();
        if (signature == _lastSignature) return false;
        _lastSignature = signature;

        string message;
        if (signature.Length == 0)
        {
            _logger.LogInformation("ops watch: all checks healthy");
            message = $"🟩 **Hệ thống ổn định** — mọi kiểm tra đều đạt ({report.At:HH:mm} UTC).";
        }
        else
        {
            var lines = report.Checks
                .Where(c => !c.Ok)
                .Select(c => $"{(c.Critical ? "🟥" : "🟧")} **{c.Name}**: {c.Detail}");
            _logger.LogWarning("ops watch: degraded — {Signature}", signature);
            message = $"🟥 **Kiểm tra hệ thống có vấn đề** ({report.At:HH:mm} UTC)\n" + string.Join('\n', lines);
        }

        try
        {
            await _send(message, token);
        }
        catch (Exception ex) when (!token.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "ops watch: could not post the health alert");
        }
        return true;
    }

    private static async Task PostAsync(string? webhook, string content, CancellationToken token)
    {
        if (webhook is null) return;

        var response = await Http.PostAsJsonAsync(webhook, new { content }, token);
        response.EnsureSuccessStatusCode();
    }
}
