using AOC.Domain.Gameplay;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Engine;

public class GiaiMaTurnTests
{
    private static readonly string[] H = ["h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8"];
    private const string Now = "2026-01-01T00:00:00.000Z";

    private static string At(int sec) =>
        DateTimeOffset.Parse(Now).AddSeconds(sec).UtcDateTime
            .ToString("yyyy-MM-ddTHH:mm:ss.fffZ");

    private static string CodeOf(Action fn)
    {
        try
        {
            fn();
        }
        catch (RuleError e)
        {
            return e.Code;
        }
        return "NO_ERROR";
    }

    private static GiaiMaState OpenHint(GiaiMaState s, string hint, string now)
        => GiaiMaTurn.StartWindow(GiaiMaTurn.PickHint(s, hint), now);

    private static GiaiMaState PlayHint(GiaiMaState s, string hint, string now)
        => GiaiMaTurn.StartWindow(GiaiMaTurn.PickHint(s, hint), now);

    private static GiaiMaState PlayHints(string[] ids, string[] hintOrder,
        Func<string, string, bool> answers)
    {
        var s = GiaiMaTurn.StartGiaiMa(ids, H);
        for (var i = 0; i < hintOrder.Length; i++)
        {
            if (s.Step != "hints") break;
            var hint = hintOrder[i];
            s = PlayHint(s, hint, At(i * 20));
            var byPlayer = s.Players
                .Where(p => !p.KeywordLocked)
                .ToDictionary(p => p.Id, p => answers(hint, p.Id));
            s = GiaiMaTurn.ResolveOpenHint(s, byPlayer);
        }
        return s;
    }

    [Fact]
    public void Setup_AcceptsAnyPlayerCount()
    {
        Assert.Equal("NO_ERROR", CodeOf(() => GiaiMaTurn.StartGiaiMa(["a"], H)));
        Assert.Equal("NO_ERROR", CodeOf(() => GiaiMaTurn.StartGiaiMa(["a", "b", "c", "d", "e"], H)));
    }

    [Fact]
    public void Setup_StartsAtKeyword100WithNoOpenHint()
    {
        var s = GiaiMaTurn.StartGiaiMa(["a", "b"], H);
        Assert.Equal(100, GiaiMaTurn.KeywordValueFor(s, "a"));
        Assert.Empty(s.Picked);
        Assert.Null(s.OpenHint);
    }

    [Fact]
    public void Windows_MayOpenHintsInAnyOrder()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h5", Now);
        Assert.Equal("h5", s.OpenHint);
        s = GiaiMaTurn.ResolveOpenHint(s, new Dictionary<string, bool> { ["a"] = true });
        s = PlayHint(s, "h1", At(20));
        Assert.Equal("h1", s.OpenHint);
        Assert.Equal(["h5"], s.Picked);
    }

    [Fact]
    public void Windows_OnlyOneAtATime()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now);
        Assert.Equal("WINDOW_OPEN", CodeOf(() => OpenHint(s, "h2", Now)));
    }

    [Fact]
    public void Windows_PickedHintCannotReopen()
    {
        var s = GiaiMaTurn.ResolveOpenHint(
            OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now),
            new Dictionary<string, bool> { ["a"] = true });
        Assert.Equal("HINT_CONSUMED", CodeOf(() => OpenHint(s, "h1", Now)));
    }

    [Fact]
    public void Windows_ResolveWithoutOpenWindowRejected()
    {
        Assert.Equal("NO_OPEN_HINT", CodeOf(() => GiaiMaTurn.ResolveOpenHint(
            GiaiMaTurn.StartGiaiMa(["a"], H), new Dictionary<string, bool> { ["a"] = true })));
    }

    [Fact]
    public void Windows_CloseWithoutResolvingKeepsHintAvailable()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h3", Now);
        s = GiaiMaTurn.CloseHintWindow(s);
        Assert.Null(s.OpenHint);
        Assert.Contains("h3", GiaiMaTurn.RemainingHints(s));
        Assert.Empty(s.Picked);
    }

    [Fact]
    public void Windows_CloseWithoutWindowRejected()
    {
        Assert.Equal("NO_OPEN_HINT", CodeOf(() =>
            GiaiMaTurn.CloseHintWindow(GiaiMaTurn.StartGiaiMa(["a"], H))));
    }

    [Fact]
    public void Resolution_RevealsHintToCorrectPlayersOnly()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "h1", Now);
        s = GiaiMaTurn.ResolveOpenHint(s, new Dictionary<string, bool> { ["a"] = true, ["b"] = false });
        Assert.Equal(90, GiaiMaTurn.KeywordValueFor(s, "a"));
        Assert.Equal(100, GiaiMaTurn.KeywordValueFor(s, "b"));
        Assert.Equal(["h1"], s.Players.First(p => p.Id == "a").Revealed);
        Assert.Empty(s.Players.First(p => p.Id == "b").Revealed);
    }

    [Fact]
    public void Resolution_MissingAnswerCountsAsWrong()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "h1", Now);
        s = GiaiMaTurn.ResolveOpenHint(s, new Dictionary<string, bool> { ["a"] = true });
        Assert.Equal(100, GiaiMaTurn.KeywordValueFor(s, "b"));
        Assert.Empty(s.Players.First(p => p.Id == "b").Revealed);
    }

    [Fact]
    public void Resolution_LockedPlayerNotRevealed()
    {
        var s = GiaiMaTurn.LockKeyword(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "a");
        s = OpenHint(s, "h1", Now);
        s = GiaiMaTurn.ResolveOpenHint(s, new Dictionary<string, bool> { ["a"] = true, ["b"] = true });
        Assert.Empty(s.Players.First(p => p.Id == "a").Revealed);
        Assert.Equal(["h1"], s.Players.First(p => p.Id == "b").Revealed);
    }

    [Fact]
    public void Resolution_AllHintsResolvedKeepsTheRoundOpenForTheFinalKeyword()
    {
        var s = PlayHints(["a", "b"], H, (_, _) => false);

        Assert.Equal("hints", s.Step);
        Assert.Empty(GiaiMaTurn.RemainingHints(s));
        Assert.Equal(8, s.Picked.Count);

        // the eight hints are the ONLY thing that runs out: the final keyword
        // chance survives, both to arm (staff) and to send (player).
        var armed = GiaiMaTurn.StartKeywordCountdown(s, At(200));
        Assert.True(GiaiMaTurn.KeywordWindowOpen(armed, At(210)));
        var sent = GiaiMaTurn.LockKeyword(armed, "a");
        Assert.True(sent.Players.First(p => p.Id == "a").KeywordLocked);

        // and only the console's own end-round action closes the round
        Assert.Equal("ended", GiaiMaTurn.EndGiaiMa(sent).Step);
    }

    [Fact]
    public void Keyword_SubmittingLocksButAwardsNothing()
    {
        var s = GiaiMaTurn.StartGiaiMa(["a", "b"], H);
        s = GiaiMaTurn.ResolveOpenHint(OpenHint(s, "h1", Now),
            new Dictionary<string, bool> { ["a"] = true, ["b"] = false });
        s = GiaiMaTurn.ResolveOpenHint(PlayHint(s, "h2", At(20)),
            new Dictionary<string, bool> { ["a"] = true, ["b"] = false });
        s = GiaiMaTurn.LockKeyword(s, "a");
        Assert.True(s.Players.First(p => p.Id == "a").KeywordLocked);
        Assert.Equal(0, GiaiMaTurn.GiaiMaPoints(s, "a"));
        Assert.False(s.Players.First(p => p.Id == "a").Eliminated);
    }

    [Fact]
    public void Keyword_JudgingCorrectEarnsValueFrozenAtSubmit()
    {
        var s = GiaiMaTurn.StartGiaiMa(["a", "b"], H);
        s = GiaiMaTurn.ResolveOpenHint(OpenHint(s, "h1", Now),
            new Dictionary<string, bool> { ["a"] = true, ["b"] = false });
        s = GiaiMaTurn.ResolveOpenHint(PlayHint(s, "h2", At(20)),
            new Dictionary<string, bool> { ["a"] = true, ["b"] = false });
        s = GiaiMaTurn.LockKeyword(s, "a");
        s = GiaiMaTurn.JudgeKeyword(s, "a", true);
        Assert.Equal(80, GiaiMaTurn.GiaiMaPoints(s, "a"));
        Assert.False(s.Players.First(p => p.Id == "a").Eliminated);
    }

    [Fact]
    public void Keyword_JudgingWrongEarnsZeroAndEliminates()
    {
        var s = GiaiMaTurn.LockKeyword(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "a");
        s = GiaiMaTurn.JudgeKeyword(s, "a", false);
        Assert.Equal(0, GiaiMaTurn.GiaiMaPoints(s, "a"));
        Assert.True(s.Players.First(p => p.Id == "a").Eliminated);
    }

    [Fact]
    public void Keyword_JudgingUnsubmittedRefused()
    {
        var s = GiaiMaTurn.StartGiaiMa(["a", "b"], H);
        Assert.Equal("NOT_SUBMITTED", CodeOf(() => GiaiMaTurn.JudgeKeyword(s, "a", true)));
    }

    [Fact]
    public void Keyword_EachPlayerSubmitsOnce()
    {
        var s = GiaiMaTurn.LockKeyword(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "a");
        Assert.Equal("ALREADY_SUBMITTED", CodeOf(() => GiaiMaTurn.LockKeyword(s, "a")));
    }

    [Fact]
    public void Keyword_SubmittingDoesNotEndTheRound()
    {
        var s = GiaiMaTurn.LockKeyword(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "a");
        Assert.Equal("hints", s.Step);
        s = GiaiMaTurn.LockKeyword(s, "b");
        Assert.Equal("hints", s.Step);
        s = GiaiMaTurn.JudgeKeyword(s, "a", true);
        s = GiaiMaTurn.JudgeKeyword(s, "b", false);
        Assert.Equal("hints", s.Step);
        Assert.Equal("ended", GiaiMaTurn.EndGiaiMa(s).Step);
    }

    [Fact]
    public void Keyword_NoSubmissionsAfterRoundEnded()
    {
        var s = GiaiMaTurn.EndGiaiMa(GiaiMaTurn.StartGiaiMa(["a", "b"], H));
        Assert.Equal("WRONG_STAGE", CodeOf(() => GiaiMaTurn.LockKeyword(s, "a")));
    }

    [Fact]
    public void WorkedPayouts()
    {
        var s = PlayHints(["a", "b"], H, (hint, who) => who switch
        {
            "a" => hint is "h1" or "h4" or "h7",
            "b" => hint == "h2",
            _ => false
        });
        Assert.Equal(70, GiaiMaTurn.KeywordValueFor(s, "a"));
        Assert.Equal(90, GiaiMaTurn.KeywordValueFor(s, "b"));
    }

    [Fact]
    public void Window_OpenAtOpenAndJustInside15s()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now);
        Assert.True(GiaiMaTurn.IsWindowOpen(s, Now));
        Assert.True(GiaiMaTurn.IsWindowOpen(s, At(RuleBatches.GiaiMa.HintWindowS)));
    }

    [Fact]
    public void Window_ClosedPast15s()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now);
        var past = DateTimeOffset.Parse(Now)
            .AddSeconds(RuleBatches.GiaiMa.HintWindowS)
            .AddMilliseconds(1)
            .UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.fffZ");
        Assert.False(GiaiMaTurn.IsWindowOpen(s, past));
    }

    [Fact]
    public void Window_ClosedWhenNoWindowOpen()
    {
        Assert.False(GiaiMaTurn.IsWindowOpen(GiaiMaTurn.StartGiaiMa(["a"], H), Now));
    }

    [Fact]
    public void Window_ResolveAndCloseBothEndIt()
    {
        var resolved = GiaiMaTurn.ResolveOpenHint(
            OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now),
            new Dictionary<string, bool> { ["a"] = true });
        Assert.False(GiaiMaTurn.IsWindowOpen(resolved, Now));

        var closed = GiaiMaTurn.CloseHintWindow(
            OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now));
        Assert.False(GiaiMaTurn.IsWindowOpen(closed, Now));
    }

    [Fact]
    public void WhoMayAnswer_ActivePlayerWhileWindowOpen()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "h1", Now);
        Assert.True(GiaiMaTurn.CanPlayerAnswer(s, "a", Now));
    }

    [Fact]
    public void WhoMayAnswer_NobodyAfterWindowClosed()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now);
        Assert.False(GiaiMaTurn.CanPlayerAnswer(s, "a", At(20)));
    }

    [Fact]
    public void WhoMayAnswer_SubmittedPlayerCannot()
    {
        var s = GiaiMaTurn.LockKeyword(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "a");
        s = OpenHint(s, "h1", Now);
        Assert.False(GiaiMaTurn.CanPlayerAnswer(s, "a", Now));
        Assert.True(GiaiMaTurn.CanPlayerAnswer(s, "b", Now));
    }

    [Fact]
    public void WhoMayAnswer_EliminatedPlayerCannot()
    {
        var s = GiaiMaTurn.LockKeyword(GiaiMaTurn.StartGiaiMa(["a", "b"], H), "a");
        s = GiaiMaTurn.JudgeKeyword(s, "a", false);
        s = OpenHint(s, "h1", Now);
        Assert.False(GiaiMaTurn.CanPlayerAnswer(s, "a", Now));
    }

    [Fact]
    public void WhoMayAnswer_StrangerCannot()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now);
        Assert.False(GiaiMaTurn.CanPlayerAnswer(s, "stranger", Now));
    }


    [Fact]
    public void Pick_RevealsTheHintButStartsNoClock()
    {
        var s = GiaiMaTurn.PickHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1");

        Assert.Equal("h1", s.OpenHint);
        Assert.False(s.HintWindow.HasStarted);
        Assert.False(GiaiMaTurn.IsWindowOpen(s, Now));
        Assert.False(GiaiMaTurn.CanPlayerAnswer(s, "a", Now));
    }

    [Fact]
    public void StartWindow_OpensTheClockOnThePickedHint()
    {
        var s = GiaiMaTurn.StartWindow(
            GiaiMaTurn.PickHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1"), Now);

        Assert.True(GiaiMaTurn.IsWindowOpen(s, Now));
        Assert.True(GiaiMaTurn.CanPlayerAnswer(s, "a", Now));
    }

    [Fact]
    public void StartWindow_WithoutAPick_IsRefused()
    {
        var s = GiaiMaTurn.StartGiaiMa(["a"], H);
        Assert.Equal("NO_OPEN_HINT", CodeOf(() => GiaiMaTurn.StartWindow(s, Now)));
    }

    [Fact]
    public void StartWindow_WhileRunning_IsRefused()
    {
        var s = GiaiMaTurn.StartWindow(
            GiaiMaTurn.PickHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1"), Now);
        Assert.Equal("WINDOW_OPEN", CodeOf(() => GiaiMaTurn.StartWindow(s, At(3))));
        Assert.True(GiaiMaTurn.IsWindowOpen(s, At(3)));
    }

    [Fact]
    public void Pick_WhileAHintIsOpen_IsRefused()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now);
        Assert.Equal("WINDOW_OPEN", CodeOf(() => GiaiMaTurn.PickHint(s, "h2")));
    }

    [Fact]
    public void CloseHintWindow_LeavesAPickedHintWithoutAClock()
    {
        var s = GiaiMaTurn.CloseHintWindow(OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now));
        Assert.Null(s.OpenHint);
        Assert.False(s.HintWindow.HasStarted);
        Assert.Contains("h1", GiaiMaTurn.RemainingHints(s));
    }

    [Fact]
    public void KeywordWindow_OpenByDefaultBeforeTheCountdown()
    {
        var s = GiaiMaTurn.StartGiaiMa(["a"], H);
        Assert.True(GiaiMaTurn.KeywordWindowOpen(s, Now));
        Assert.False(GiaiMaTurn.KeywordWindowRunning(s, Now));
    }

    [Fact]
    public void KeywordWindow_CountdownClosesHintsWhileItRunsAndEverythingAfterIt()
    {
        var s = GiaiMaTurn.StartKeywordCountdown(
            GiaiMaTurn.PickHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1"), At(10));

        Assert.True(GiaiMaTurn.KeywordWindowRunning(s, At(12)));
        Assert.True(GiaiMaTurn.KeywordWindowOpen(s, At(12)));

        Assert.False(GiaiMaTurn.KeywordWindowOpen(s, At(26)));
        Assert.False(GiaiMaTurn.IsWindowOpen(s, At(26)));
        Assert.False(GiaiMaTurn.CanPlayerAnswer(s, "a", At(26)));
    }

    [Fact]
    public void KeywordWindow_CountdownRefusedWhileItRunsAndArmableAgainOnceSpent()
    {
        var s = GiaiMaTurn.StartKeywordCountdown(GiaiMaTurn.StartGiaiMa(["a"], H), Now);
        Assert.Equal("WINDOW_OPEN", CodeOf(() => GiaiMaTurn.StartKeywordCountdown(s, At(2))));
        Assert.Equal("WINDOW_OPEN", CodeOf(() => GiaiMaTurn.StartKeywordCountdown(s, At(14))));

        var again = GiaiMaTurn.StartKeywordCountdown(s, At(20));
        Assert.True(GiaiMaTurn.KeywordWindowRunning(again, At(30)));
        Assert.Equal(At(35), again.KeywordClosesAt);
    }

    [Fact]
    public void StartWindow_AlsoOpensTheKeywordCountdown()
    {
        var s = GiaiMaTurn.StartWindow(
            GiaiMaTurn.PickHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1"), Now);

        Assert.Equal(At(15), s.KeywordClosesAt);
        Assert.True(GiaiMaTurn.KeywordWindowRunning(s, Now));
        Assert.True(GiaiMaTurn.KeywordWindowOpen(s, At(14)));
        Assert.False(GiaiMaTurn.KeywordWindowOpen(s, At(16)));
    }

    [Fact]
    public void StartWindow_RefusesWhileTheStandaloneKeywordCountdownRuns()
    {
        var s = GiaiMaTurn.StartKeywordCountdown(
            GiaiMaTurn.PickHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1"), At(10));

        Assert.Equal("WINDOW_OPEN", CodeOf(() => GiaiMaTurn.StartWindow(s, At(12))));
        Assert.True(GiaiMaTurn.KeywordWindowRunning(s, At(12)));
        Assert.False(GiaiMaTurn.IsWindowOpen(s, At(12)));
    }

    [Fact]
    public void StartWindow_RunsAgainOnceTheStandaloneKeywordCountdownRanOut()
    {
        var s = GiaiMaTurn.StartKeywordCountdown(
            GiaiMaTurn.PickHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1"), Now);

        var next = GiaiMaTurn.StartWindow(s, At(20));

        Assert.True(GiaiMaTurn.IsWindowOpen(next, At(20)));
        Assert.True(GiaiMaTurn.CanPlayerAnswer(next, "a", At(20)));
        Assert.Equal(At(35), next.KeywordClosesAt);
    }

    [Fact]
    public void Second_hint_opens_its_own_window_and_rearms_the_keyword_clock()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now);
        s = GiaiMaTurn.ResolveOpenHint(s, new Dictionary<string, bool> { ["a"] = true });
        Assert.Equal(At(15), s.KeywordClosesAt);

        var next = GiaiMaTurn.StartWindow(GiaiMaTurn.PickHint(s, "h2"), At(20));

        Assert.Equal("h2", next.OpenHint);
        Assert.True(GiaiMaTurn.IsWindowOpen(next, At(20)));
        Assert.True(GiaiMaTurn.CanPlayerAnswer(next, "a", At(20)));
        Assert.Equal(At(35), next.KeywordClosesAt);
        Assert.True(GiaiMaTurn.KeywordWindowOpen(next, At(34)));
        Assert.False(GiaiMaTurn.KeywordWindowOpen(next, At(36)));
    }

    [Fact]
    public void StartKeywordCountdown_RefusedWhileTheWindowRunsAndOpenOnceItRanOut()
    {
        var s = OpenHint(GiaiMaTurn.StartGiaiMa(["a"], H), "h1", Now);

        Assert.Equal("WINDOW_OPEN", CodeOf(() => GiaiMaTurn.StartKeywordCountdown(s, At(2))));

        var armed = GiaiMaTurn.StartKeywordCountdown(s, At(20));
        Assert.True(GiaiMaTurn.KeywordWindowRunning(armed, At(25)));
        Assert.False(GiaiMaTurn.KeywordWindowRunning(armed, At(36)));
    }
}
