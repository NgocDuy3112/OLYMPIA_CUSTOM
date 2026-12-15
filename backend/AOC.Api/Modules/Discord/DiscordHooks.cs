using Microsoft.Extensions.Logging;

namespace AOC.Api.Modules.Discord;

/// <summary>
/// The two commit points a player's buzz can travel through: the REST command route
/// (<c>POST /api/matches/{id}/live/commands</c>) and the SignalR hub
/// (<see cref="AOC.Api.Realtime.PlayerLiveHub"/>). Both must tell Discord the same thing, so
/// both call the same one-liner instead of each keeping its own copy.
///
/// <para>Resolved, not required: a partial host without the bot has no <see cref="IDiscordVoice"/>
/// registered, and the game must not care. Also fail-soft: the buzz has already committed, so
/// nothing Discord does — including throwing — may reach the player's ack.</para>
/// </summary>
public static class DiscordHooks
{
    public static void Buzz(HttpContext http, Guid matchId, Guid buzzerId)
    {
        try
        {
            http.RequestServices.GetService<IDiscordVoice>()?.OnBuzz(matchId, buzzerId.ToString());
        }
        catch (Exception error)
        {
            Warn(http, error, matchId);
        }
    }

    public static void MatchEnded(HttpContext http, Guid matchId)
    {
        try
        {
            http.RequestServices.GetService<IDiscordVoice>()?.OnMatchEnded(matchId);
        }
        catch (Exception error)
        {
            Warn(http, error, matchId);
        }
    }

    private static void Warn(HttpContext http, Exception error, Guid matchId)
        => http.RequestServices.GetService<ILoggerFactory>()
            ?.CreateLogger(typeof(DiscordHooks))
            .LogWarning(error, "discord voice hook failed for match {MatchId}", matchId);
}
