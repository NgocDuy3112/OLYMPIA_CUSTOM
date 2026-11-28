using System.Net.Http.Headers;
using System.Net.Http.Json;
using AOC.Infrastructure.Configuration;

namespace AOC.Api.Modules.Discord;

/// <summary>One outbound Discord REST call — the unit the injectable sender records in tests.</summary>
public sealed record DiscordCall(HttpMethod Method, string Path, object? Body);

/// <summary>
/// The bot's REST side (no gateway, no separate service): everything lives in
/// <c>AOC.Api</c> and is called when the show needs it. Follows the same shape as
/// <c>DiscordLoggerProvider</c> — the transport is an injectable delegate, so tests
/// never touch the network, and a missing token makes the whole client inert.
///
/// Failures are the caller's business: this class only issues calls. The caller
/// (<see cref="DiscordVoice"/>) swallows them — a Discord hiccup must never fail a
/// game action.
/// </summary>
public sealed class DiscordRestClient
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(10) };

    private readonly DiscordBotOptions options;
    private readonly Func<DiscordCall, CancellationToken, Task> send;

    public DiscordRestClient(DiscordBotOptions options)
        : this(options, (call, token) => SendAsync(options, call, token))
    {
    }

    public DiscordRestClient(DiscordBotOptions options, Func<DiscordCall, CancellationToken, Task> send)
    {
        this.options = options;
        this.send = send;
    }

    public bool Enabled => options.Configured;

    /// <summary>
    /// Server-side voice state for one guild member. Discord applies mute/deafen on the
    /// member, guild-wide — the member does not have to be in a particular channel, which
    /// is why no per-match channel id is needed for this feature.
    /// </summary>
    public async Task SetMemberAsync(string discordUserId, bool mute, bool deaf,
        CancellationToken cancellationToken)
    {
        if (!Enabled) return;

        await send(new DiscordCall(HttpMethod.Patch,
            $"/api/v10/guilds/{options.GuildId}/members/{discordUserId}",
            new { mute, deaf }), cancellationToken);
    }

    private static async Task SendAsync(DiscordBotOptions options, DiscordCall call,
        CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(call.Method, "https://discord.com" + call.Path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bot", options.BotToken);
        if (call.Body is not null) request.Content = JsonContent.Create(call.Body);
        using var response = await Http.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
    }
}
