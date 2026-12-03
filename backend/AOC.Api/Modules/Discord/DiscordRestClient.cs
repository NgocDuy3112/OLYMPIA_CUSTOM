using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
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
    /// <summary>Returns the created object's id when Discord hands one back (a message), else null.</summary>
    private readonly Func<DiscordCall, CancellationToken, Task<string?>> send;

    public DiscordRestClient(DiscordBotOptions options)
        : this(options, (call, token) => SendAsync(options, call, token))
    {
    }

    public DiscordRestClient(DiscordBotOptions options, Func<DiscordCall, CancellationToken, Task<string?>> send)
    {
        this.options = options;
        this.send = send;
    }

    public bool Enabled => options.Configured;

    /// <summary>The env default guild (<c>DISCORD_GUILD_ID</c>); a tournament may carry its own.</summary>
    public string? DefaultGuildId => options.GuildId;

    /// <summary>
    /// Server-side voice state for one guild member. Discord applies mute/deafen on the
    /// member, guild-wide — the member does not have to be in a particular channel, which
    /// is why no per-match channel id is needed for this feature. The guild is the caller's
    /// decision (the match's tournament's own, else <see cref="DefaultGuildId"/>).
    /// </summary>
    public async Task SetMemberAsync(string guildId, string discordUserId, bool mute, bool deaf,
        CancellationToken cancellationToken)
    {
        if (!Enabled) return;

        await send(new DiscordCall(HttpMethod.Patch,
            $"/api/v10/guilds/{guildId}/members/{discordUserId}",
            new { mute, deaf }), cancellationToken);
    }

    /// <summary>
    /// Post a message into a channel (Q1: the operator presses "Gửi thông báo"). Returns the
    /// created message's id so the caller can remember it on the match row; a missing id is
    /// reported as <c>null</c> rather than guessed.
    /// </summary>
    public async Task<string?> SendMessageAsync(string channelId, string content,
        CancellationToken cancellationToken)
    {
        if (!Enabled) return null;

        return await send(new DiscordCall(HttpMethod.Post,
            $"/api/v10/channels/{channelId}/messages",
            new { content }), cancellationToken);
    }

    private static async Task<string?> SendAsync(DiscordBotOptions options, DiscordCall call,
        CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(call.Method, "https://discord.com" + call.Path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bot", options.BotToken);
        if (call.Body is not null) request.Content = JsonContent.Create(call.Body);
        using var response = await Http.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();

        var raw = await response.Content.ReadAsStringAsync(cancellationToken);
        try
        {
            using var document = JsonDocument.Parse(raw);
            if (document.RootElement.ValueKind == JsonValueKind.Object
                && document.RootElement.TryGetProperty("id", out var id)
                && id.ValueKind == JsonValueKind.String)
                return id.GetString();
        }
        catch (JsonException)
        {
            // A PATCH member call answers JSON too, but no id is needed there.
        }
        return null;
    }
}
