using AOC.Api.Shared;
using AOC.Infrastructure.Configuration;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// One home for the profile field shapes. These pin the two deliberate tightenings that came
/// with the consolidation, so a future edit cannot quietly re-loosen them.
/// </summary>
public class PlayerProfileRulesTests
{
    [Theory]
    [InlineData("duy@example.com", true)]
    [InlineData("DUY@Example.COM", true)]          // normalized before the check at both call sites
    [InlineData("a@b.co", true)]
    [InlineData("a@b.c", false)]                   // the desk's stricter rule wins over register's old one
    [InlineData("no-at-sign.example.com", false)]
    [InlineData("a@b", false)]
    [InlineData("", false)]
    public void Email_shape_is_the_stricter_of_the_two_the_repo_carried(string raw, bool ok)
        => Assert.Equal(ok, PlayerProfileRules.EmailOk(PlayerProfileRules.NormalizeEmail(raw)));

    [Fact]
    public void Email_is_trimmed_and_lowercased()
    {
        Assert.Equal("duy@example.com", PlayerProfileRules.NormalizeEmail("  Duy@Example.com  "));
    }

    [Fact]
    public void Email_length_follows_the_column()
    {
        Assert.Equal(255, PlayerProfileRules.EmailMax);
        Assert.True(PlayerProfileRules.EmailOk(new string('a', 250) + "@b.co"));    // 255
        Assert.False(PlayerProfileRules.EmailOk(new string('a', 251) + "@b.co"));   // 256
    }

    [Theory]
    [InlineData("123456789012345", true)]           // 15 digits
    [InlineData("123456789012345678901234567890", true)] // 30 digits
    [InlineData("12345678901234", false)]           // 14 digits
    [InlineData("1234567890123456789012345678901", false)] // 31 digits
    [InlineData("duy#1234", false)]
    [InlineData("https://discord.gg/abc", false)]
    public void Discord_is_a_snowflake_and_nothing_else(string raw, bool ok)
        => Assert.Equal(ok, PlayerProfileRules.DiscordIdPattern.IsMatch(raw));

    [Fact]
    public void A_blank_discord_id_is_no_discord_id()
    {
        Assert.Null(PlayerProfileRules.NormalizeDiscordId(""));
        Assert.Null(PlayerProfileRules.NormalizeDiscordId("   "));
        Assert.Null(PlayerProfileRules.NormalizeDiscordId(null));
        Assert.Equal("123456789012345678", PlayerProfileRules.NormalizeDiscordId(" 123456789012345678 "));
    }

    [Fact]
    public void Display_name_bounds_match_the_column()
    {
        Assert.True(PlayerProfileRules.DisplayNameOk("A"));
        Assert.False(PlayerProfileRules.DisplayNameOk(""));
        Assert.True(PlayerProfileRules.DisplayNameOk(new string('a', 100)));
        Assert.False(PlayerProfileRules.DisplayNameOk(new string('a', 101)));
    }

    [Fact]
    public void Password_floor_has_two_levels_one_per_surface()
    {
        Assert.Equal(8, PlayerProfileRules.PasswordMin(Surface.GAMEPLAY));
        Assert.Equal(12, PlayerProfileRules.PasswordMin(Surface.PORTAL));
    }
}
