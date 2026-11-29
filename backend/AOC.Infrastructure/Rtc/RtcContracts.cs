namespace AOC.Infrastructure.Rtc;

public sealed record RtcToken(string Url, string Token, string Identity, int ExpiresIn);

public enum RtcRole
{
    Player,
    Operator,
    Spectator
}
