using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using AOC.Api.Modules.Discord;
using Xunit;

namespace AOC.Tests.Discord;

/// <summary>
/// The one-liner both buzz paths (REST command route and the SignalR hub) call. The hub itself
/// needs a connected client to drive, so the seam is what gets pinned here: after a committed
/// buzz the voice hook fires exactly once, and a host without the bot simply has none.
/// </summary>
public class DiscordHooksTests
{
    private sealed class RecordingVoice : IDiscordVoice
    {
        public List<Guid> Buzzed { get; } = [];
        public bool Enabled => true;
        public bool ThrowOnBuzz { get; init; }

        public void PostApply(Guid matchId, string roundId, AOC.Api.Modules.Live.LiveRecord<System.Text.Json.JsonElement> record,
            AOC.Api.Modules.Live.LiveAction action)
        {
        }

        public void OnBuzz(Guid matchId)
        {
            Buzzed.Add(matchId);
            if (ThrowOnBuzz) throw new InvalidOperationException("discord is down");
        }

        public Task<string?> SendMessageAsync(string channelId, string content,
            CancellationToken cancellationToken) => Task.FromResult<string?>(null);
    }

    private static HttpContext ContextWith(IDiscordVoice? voice)
    {
        var services = new ServiceCollection();
        if (voice is not null) services.AddSingleton(voice);
        return new DefaultHttpContext { RequestServices = services.BuildServiceProvider() };
    }

    [Fact]
    public void A_committed_buzz_tells_discord_once()
    {
        var voice = new RecordingVoice();
        var matchId = Guid.NewGuid();

        DiscordHooks.Buzz(ContextWith(voice), matchId);

        Assert.Equal([matchId], voice.Buzzed);
    }

    [Fact]
    public void A_host_without_the_bot_does_nothing()
    {
        // Resolved, not required (the wave-2 rule): a partial deployment has no voice service.
        var exception = Record.Exception(() => DiscordHooks.Buzz(ContextWith(null), Guid.NewGuid()));

        Assert.Null(exception);
    }

    [Fact]
    public void A_voice_that_throws_does_not_reach_the_game()
    {
        // The hook runs after the commit and before the ack: a Discord failure must not skip
        // the ack or turn a successful buzz into "something went wrong" for the player.
        var exception = Record.Exception(() =>
            DiscordHooks.Buzz(ContextWith(new RecordingVoice { ThrowOnBuzz = true }), Guid.NewGuid()));

        Assert.Null(exception);
    }
}
