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
    public static void Buzz(HttpContext http, Guid matchId)
    {
        try
        {
            http.RequestServices.GetService<IDiscordVoice>()?.OnBuzz(matchId);
        }
        catch (Exception error)
        {
            // The buzz is committed and acked; voice state is best effort (rule 1 of the module).
            http.RequestServices.GetService<ILoggerFactory>()
                ?.CreateLogger(typeof(DiscordHooks))
                .LogWarning(error, "discord voice hook failed for match {MatchId}", matchId);
        }
    }
}
