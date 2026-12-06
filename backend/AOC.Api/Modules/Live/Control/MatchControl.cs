namespace AOC.Api.Modules.Live;

public static class MatchControl
{
    /// <summary>
    /// How long a console's claim survives without a beat. It decides only whether the holder
    /// is shown as still answering — never who may take the match.
    /// </summary>
    public static readonly TimeSpan StaleAfter = TimeSpan.FromSeconds(90);

    public static bool IsFresh(DateTime? heartbeatAt, DateTime now) =>
        heartbeatAt is { } at && now - at < StaleAfter;

    /// <summary>
    /// Who may hold the match. A lease that ran out does not free the seat: the room last
    /// saw that desk in charge, and a console that stopped beating is far more often a screen
    /// that fell asleep or a laptop that lost Wi-Fi than an operator who walked away. Taking
    /// the match from them is <paramref name="takeover"/> — a press, with a name on it — so
    /// "quyền điều khiển bị chiếm" is always something somebody chose to do.
    /// </summary>
    public static bool CanHold(Guid? holderId, Guid actorId, bool takeover)
    {
        if (takeover) return true;
        if (holderId is null) return true;
        return holderId == actorId;
    }
}
