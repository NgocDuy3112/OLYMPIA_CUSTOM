using Livekit.Server.Sdk.Dotnet;
using AOC.Infrastructure.Configuration;

namespace AOC.Api.Modules.Ops;

/// <summary>
/// One <see cref="RoomServiceClient"/> for the whole process. Each construction builds its own
/// channel, and the pre-flight page asks every few seconds — a fresh client per call would leave
/// a trail of sockets for nothing. The SDK never modifies the <see cref="HttpClient"/> it is
/// handed, so one shared instance carries the timeout for every admin call.
/// </summary>
public static class LivekitRoom
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(10) };
    private static readonly object Gate = new();

    private static RoomServiceClient? _client;
    private static string? _fingerprint;

    public static RoomServiceClient Client(LivekitOptions options)
    {
        var url = options.InternalUrl ?? options.Url!;
        var fingerprint = $"{url}|{options.ApiKey}";
        lock (Gate)
        {
            if (_client is not null && _fingerprint == fingerprint) return _client;
            _client = new RoomServiceClient(url, options.ApiKey!, options.ApiSecret!, Http);
            _fingerprint = fingerprint;
            return _client;
        }
    }
}
