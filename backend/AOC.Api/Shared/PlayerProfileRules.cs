using System.Text.RegularExpressions;
using AOC.Infrastructure.Configuration;

namespace AOC.Api.Shared;

/// <summary>
/// The one home for what a player's profile fields may hold. Three call sites had grown
/// their own copies of the same rules — two email regexes that disagreed, two Discord
/// copies, two display-name bounds — so a value the desk accepted could be refused at
/// register, and vice versa.
///
/// <para>This file owns the <b>shape</b> only. Each call site keeps its own error type and
/// Vietnamese message, because the desk answers with
/// <c>TournamentError</c> and the auth routes with <c>ApiException</c>, and both messages
/// are pinned by tests.</para>
/// </summary>
public static class PlayerProfileRules
{
    /// <summary>
    /// Canonical email shape — the stricter of the two the repo carried: the Players desk
    /// already demanded a 2+ character TLD (<c>^[^\s@]+@[^\s@]+\.[^\s@]{2,}$</c>) while the
    /// register route accepted a one-letter one. Two non-empty sides, no whitespace, a dot
    /// and a TLD of at least two characters.
    /// </summary>
    public static readonly Regex EmailPattern = new(@"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", RegexOptions.Compiled);

    /// <summary>A Discord snowflake: 15–30 digits, never a tag (<c>name#1234</c>) or a URL.</summary>
    public static readonly Regex DiscordIdPattern = new("^[0-9]{15,30}$", RegexOptions.Compiled);

    public const int DisplayNameMin = 1;

    /// <summary>Matches the <c>users.display_name</c> column and the desktop's own bound.</summary>
    public const int DisplayNameMax = 100;

    /// <summary>Matches the <c>users.email</c> column.</summary>
    public const int EmailMax = 255;

    /// <summary>Matches the <c>users.discord_id</c> column.</summary>
    public const int DiscordIdMax = 30;

    /// <summary>
    /// Two levels, one constant per surface: an operator credential guards the whole portal
    /// (12 characters), a contestant typing on a tablet gets 8.
    /// </summary>
    public static int PasswordMin(Surface surface) => surface == Surface.PORTAL ? 12 : 8;

    public static bool EmailOk(string normalized)
        => normalized.Length <= EmailMax && EmailPattern.IsMatch(normalized);

    public static bool DisplayNameOk(string trimmed)
        => trimmed.Length is >= DisplayNameMin and <= DisplayNameMax;

    /// <summary>Emails are stored and compared trimmed and lowercased (the index is on the raw value).</summary>
    public static string NormalizeEmail(string raw) => raw.Trim().ToLowerInvariant();

    /// <summary>
    /// Discord is optional: a blank string means "no Discord" and is stored as NULL, because
    /// the column is unique and <c>""</c> would let exactly one account claim "nothing".
    /// </summary>
    public static string? NormalizeDiscordId(string? raw)
    {
        var trimmed = raw?.Trim();
        if (string.IsNullOrEmpty(trimmed)) return null;
        return trimmed;
    }
}
