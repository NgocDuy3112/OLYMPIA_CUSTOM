using System.Text.Json;
using AOC.Api.Modules.Discord;
using AOC.Infrastructure.Configuration;
using Xunit;

namespace AOC.Tests.Discord;

/// <summary>
/// The REST half of the bot: paths, bodies, the Bot header and — most important — that a
/// client without credentials is completely inert (same philosophy as the log webhook).
/// </summary>
public class DiscordRestClientTests
{
    private sealed class Recorder
    {
        public List<DiscordCall> Calls { get; } = [];

        /// <summary>What Discord would answer with: a message id for a POST that created one.</summary>
        public string? MessageId { get; set; }

        public Func<DiscordCall, CancellationToken, Task<string?>> Send => (call, _) =>
        {
            Calls.Add(call);
            return Task.FromResult(call.Method == HttpMethod.Post ? MessageId : null);
        };
    }

    [Fact]
    public async Task Member_patch_targets_the_guild_member_with_mute_and_deaf()
    {
        var recorder = new Recorder();
        var client = new DiscordRestClient(
            new DiscordBotOptions("bot-token", "999888777666555444"), recorder.Send);

        await client.SetMemberAsync("999888777666555444", "123456789012345678",
            mute: true, deaf: true, CancellationToken.None);

        var call = Assert.Single(recorder.Calls);
        Assert.Equal(HttpMethod.Patch, call.Method);
        Assert.Equal(
            "/api/v10/guilds/999888777666555444/members/123456789012345678", call.Path);
        Assert.Equal(
            "{\"mute\":true,\"deaf\":true}",
            JsonSerializer.Serialize(call.Body));
    }

    [Fact]
    public async Task Without_a_token_nothing_is_sent()
    {
        var recorder = new Recorder();
        var client = new DiscordRestClient(new DiscordBotOptions(null, "999888777666555444"), recorder.Send);

        Assert.False(client.Enabled);
        await client.SetMemberAsync("999888777666555444", "123456789012345678", true, true,
            CancellationToken.None);

        Assert.Empty(recorder.Calls);
    }

    [Fact]
    public async Task The_guild_is_the_callers_not_the_env_defaults()
    {
        // The env guild is only a fallback for callers that have no tournament guild;
        // an explicit guild always wins, so a tournament never mutes into the wrong server.
        var recorder = new Recorder();
        var client = new DiscordRestClient(
            new DiscordBotOptions("bot-token", "111222333444555666"), recorder.Send);

        await client.SetMemberAsync("999888777666555444", "123456789012345678", true, true,
            CancellationToken.None);

        var call = Assert.Single(recorder.Calls);
        Assert.Equal(
            "/api/v10/guilds/999888777666555444/members/123456789012345678", call.Path);
    }

    [Fact]
    public async Task A_message_post_targets_the_channel_and_returns_its_id()
    {
        var recorder = new Recorder { MessageId = "777888999000111222" };
        var client = new DiscordRestClient(
            new DiscordBotOptions("bot-token", "999888777666555444"), recorder.Send);

        var id = await client.SendMessageAsync("111222333444555666", "AOC — Vòng 1",
            CancellationToken.None);

        var call = Assert.Single(recorder.Calls);
        Assert.Equal(HttpMethod.Post, call.Method);
        Assert.Equal("/api/v10/channels/111222333444555666/messages", call.Path);
        using var body = JsonDocument.Parse(JsonSerializer.Serialize(call.Body));
        Assert.Equal("AOC — Vòng 1", body.RootElement.GetProperty("content").GetString());
        Assert.Equal("777888999000111222", id);
    }

    [Fact]
    public async Task Without_a_token_a_message_is_not_sent_and_has_no_id()
    {
        var recorder = new Recorder { MessageId = "777888999000111222" };
        var client = new DiscordRestClient(new DiscordBotOptions(null, null), recorder.Send);

        var id = await client.SendMessageAsync("111222333444555666", "hello", CancellationToken.None);

        Assert.Null(id);
        Assert.Empty(recorder.Calls);
    }
}
