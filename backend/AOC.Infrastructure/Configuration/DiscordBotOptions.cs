namespace AOC.Infrastructure.Configuration;

/// <summary>
/// Guild-level Discord bot credentials, read from the environment like every other
/// integration (<c>DISCORD_BOT_TOKEN</c> / <c>DISCORD_GUILD_ID</c>). The token is the
/// switch: with no token the whole bot is inert — no network call, no noisy log — so a
/// deployment without Discord behaves exactly as before. The guild here is only the
/// <b>default</b> mute target: a tournament may carry its own guild
/// (<c>tournaments.discord_guild_id</c>), which wins for that tournament's matches.
/// The per-match channel ids live in <c>matches.discord</c>, not here — see <c>MatchDiscord</c>.
/// </summary>
public sealed record DiscordBotOptions(string? BotToken, string? GuildId)
{
    public bool Configured => !string.IsNullOrEmpty(BotToken);
}
