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

        public Func<DiscordCall, CancellationToken, Task> Send => (call, _) =>
        {
            Calls.Add(call);
            return Task.CompletedTask;
        };
    }

    [Fact]
    public async Task Member_patch_targets_the_guild_member_with_mute_and_deaf()
    {
        var recorder = new Recorder();
        var client = new DiscordRestClient(
            new DiscordBotOptions("bot-token", "999888777666555444"), recorder.Send);

        await client.SetMemberAsync("123456789012345678", mute: true, deaf: true, CancellationToken.None);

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
        await client.SetMemberAsync("123456789012345678", true, true, CancellationToken.None);

        Assert.Empty(recorder.Calls);
    }

    [Fact]
    public async Task Without_a_guild_nothing_is_sent()
    {
        var recorder = new Recorder();
        var client = new DiscordRestClient(new DiscordBotOptions("bot-token", null), recorder.Send);

        Assert.False(client.Enabled);
        await client.SetMemberAsync("123456789012345678", true, true, CancellationToken.None);

        Assert.Empty(recorder.Calls);
    }
}
