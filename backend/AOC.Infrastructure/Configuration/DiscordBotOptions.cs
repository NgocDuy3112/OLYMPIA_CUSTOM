namespace AOC.Infrastructure.Configuration;

/// <summary>
/// Guild-level Discord bot credentials, read from the environment like every other
/// integration (<c>DISCORD_BOT_TOKEN</c> / <c>DISCORD_GUILD_ID</c>). The per-match
/// channel ids live in <c>matches.discord</c>, not here — see <c>MatchDiscord</c>.
///
/// Mirrors <see cref="DiscordLogOptions"/>: with no token the whole bot is inert —
/// no network call, no noisy log — so a deployment without Discord behaves exactly
/// as before.
/// </summary>
public sealed record DiscordBotOptions(string? BotToken, string? GuildId)
{
    public bool Configured => !string.IsNullOrEmpty(BotToken) && !string.IsNullOrEmpty(GuildId);
}
