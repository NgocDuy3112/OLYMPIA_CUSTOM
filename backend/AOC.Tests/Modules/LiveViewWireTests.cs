using System.Text.Json;
using AOC.Api.Http;
using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Modules;

public class LiveViewWireTests
{
    private const string T0 = "2026-01-01T12:00:00.000Z";

    private static readonly string[] WireKeys =
    [
        "stage", "phase2Begun", "phase2Closed", "questionIndex", "questionCount",
        "windowOpen", "oral", "openStage", "clockStarted", "buzzerId", "buzzerMs",
        "answererId", "power", "stagedPower", "turnPowerUsed",
        "pendingQuestionId", "pendingValues", "turnPicked", "picksConfirmed", "pickCount",
        "powersLeft", "hintsRemaining", "hintsPicked", "openHintId", "hintsLocked",
        "questionId", "opened", "deadlineAt", "frozenRemainingMs", "canAnswer",
        "canBuzz", "answerState", "verdicts"
    ];

    private static Dictionary<string, object?> PlayerView(string roundId, object state) =>
        LiveView.BuildPlayerView(new LiveView.ViewInput(
            "m1", roundId, 1, T0, "u1", state, []));

    private static JsonElement Raw(object state) =>
        JsonSerializer.SerializeToElement(state, JsonApi.Options);

    private static void CollectPlayerKeys(Dictionary<string, object?> view, HashSet<string> keys)
    {
        keys.UnionWith(view.Keys);

        if (view.TryGetValue("me", out var meValue) && meValue is Dictionary<string, object?> me)
            keys.UnionWith(me.Keys);

        if (view.TryGetValue("open", out var openValue) && openValue is List<object?> entries)
            foreach (var entry in entries)
                if (entry is Dictionary<string, object?> fields) keys.UnionWith(fields.Keys);

        if (view.TryGetValue("oral", out var oralValue) && oralValue is Dictionary<string, object?> oral)
            keys.UnionWith(oral.Keys);
    }

    private static void CollectConsoleKeys(string roundId, object state, HashSet<string> keys)
    {
        var facts = LiveFacts.ConsoleFacts(roundId, Raw(state), T0);
        Assert.NotNull(facts);
        keys.UnionWith(facts.Keys);
    }

    [Fact]
    public void Giai_ma_facts_carry_the_hint_tiles_in_position_order()
    {
        var questions = new List<MatchQuestion>
        {
            new()
            {
                Id = "k1", RoundId = "giai-ma", TurnId = "t1", Position = 3,
                Mode = QuestionMode.text, Kind = QuestionKind.TEXT,
                QuestionText = "hint 3", Points = 10,
                Payload = new QuestionPayload.Text(["a"]), SourceId = "s3"
            },
            new()
            {
                Id = "k0", RoundId = "giai-ma", TurnId = "t1", Position = 1,
                Mode = QuestionMode.text, Kind = QuestionKind.TEXT,
                QuestionText = "hint 1", Points = 10,
                Payload = new QuestionPayload.Text(["b"]), SourceId = "s1"
            },
            new()
            {
                Id = "kw", RoundId = "giai-ma", TurnId = "t1", Position = 2,
                Mode = QuestionMode.text, Kind = QuestionKind.KEYWORD,
                QuestionText = "keyword", Points = 20,
                Payload = new QuestionPayload.Keyword("ABCDEF"), SourceId = "s2"
            }
        };

        var facts = LiveFacts.ConsoleFacts("giai-ma", Raw(GiaiMa()), T0, questions);

        Assert.NotNull(facts);
        Assert.Equal(new List<string> { "k0", "k1" }, facts["hintIds"]);
    }

    private static GiaiMaState GiaiMa() => new()
    {
        Players = [new GiaiMaPlayer { Id = "u1" }],
        HintIds = ["h1", "h2"],
        Picked = ["h1"],
        OpenHint = "h1",
        HintWindow = AnswerWindow.TypedEveryone(15).OpenFor(T0, 15)
    };

    private static ButPhaState ButPha() => new()
    {
        QuestionIds = ["b1", "b2", "b3", "b4"],
        QuestionRevealedAt = T0,
        Window = AnswerWindow.TypedEveryone(30).OpenFor(T0, 30)
    };

    private static KhoiDongState KhoiDongRieng() => new()
    {
        Flow = Flow.rieng,
        Order = ["u1"],
        ActiveIndex = 0,
        SelectedPlayerId = "u1",
        ClockStarted = true,
        ClockStartedAt = T0,
        Runs = new Dictionary<string, Phase1State>
        {
            ["u1"] = new()
            {
                QuestionIds = ["k1", "k2"],
                BudgetS = 40,
                PointsPerCorrect = 10,
                ElapsedS = 5
            }
        }
    };

    private static KhoiDongState KhoiDongChung() => new()
    {
        Flow = Flow.chung,
        Order = ["u1"],
        Phase2 = new Phase2State
        {
            QuestionIds = ["k1"],
            Index = 0,
            Window = AnswerWindow.TypedEveryone(10).OpenFor(T0, 10)
        }
    };

    private static VeDichState VeDich() => new()
    {
        Phase = 2,
        Players =
        [
            new VeDichPlayerState
            {
                Id = "u1",
                Powers = PowerSet.Fresh().Stage(PowerKind.STAR)
            },
            new VeDichPlayerState { Id = "u2" }
        ],
        SelectedPlayerId = "u1",
        Open = new OpenQuestion
        {
            Question = new VeDichQuestion { Id = "v1", Value = 20 },
            Answerer = "u1",
            Window = AnswerWindow.BuzzOthers(5, "u1").OpenFor(T0, 5) with
            {
                Buzzer = "u2",
                BuzzerMs = 500
            },
            Revealed = true
        }
    };

    [Fact]
    public void Phase1ConsoleFactsLeaveOutTurnPicked()
    {
        var phase1 = new VeDichState
        {
            Phase = 1,
            Players = [new VeDichPlayerState { Id = "u1" }, new VeDichPlayerState { Id = "u2" }]
        };

        var phase1Facts = LiveFacts.ConsoleFacts("ve-dich", Raw(phase1), T0);
        var phase2Facts = LiveFacts.ConsoleFacts("ve-dich", Raw(VeDich()), T0);

        Assert.NotNull(phase1Facts);
        Assert.NotNull(phase2Facts);
        Assert.DoesNotContain("turnPicked", phase1Facts.Keys);
        Assert.Equal(0, Assert.IsType<int>(phase2Facts["turnPicked"]));
    }

    [Fact]
    public void The_ve_dich_projection_carries_the_engine_capabilities()
    {
        var view = PlayerView("ve-dich", VeDich());

        var caps = Assert.IsType<VeDichCapabilities>(view["capabilities"]);
        var wire = JsonSerializer.SerializeToElement(caps, JsonApi.Options);

        Assert.Equal(
            [
                "canOpenQuestion", "canSwitchQuestion", "canReveal", "canStartClock",
                "canOpenBuzz", "canCloseQuestion",
                "canResolve", "canStorePower", "canUnstagePower", "canEndTurn"
            ],
            wire.EnumerateObject().Select(property => property.Name));

        Assert.False(caps.CanSwitchQuestion);
        Assert.False(caps.CanReveal);
        Assert.True(caps.CanResolve);
    }

    [Fact]
    public void GiaiMa_SecondHintWindow_StillTellsThePlayerItsDeadline()
    {
        var afterFirst = GiaiMaTurn.StartWindow(
            GiaiMaTurn.PickHint(GiaiMaTurn.StartGiaiMa(["u1"], ["h1", "h2"]), "h1"), T0);
        afterFirst = GiaiMaTurn.ResolveOpenHint(afterFirst,
            new Dictionary<string, bool> { ["u1"] = true });
        var second = GiaiMaTurn.StartWindow(
            GiaiMaTurn.PickHint(afterFirst, "h2"), "2026-01-01T12:00:20.000Z");

        var view = LiveView.BuildPlayerView(new LiveView.ViewInput(
            "m1", "giai-ma", 1, "2026-01-01T12:00:20.000Z", "u1", second, []));

        var open = Assert.IsType<List<object?>>(view["open"]);
        var entry = Assert.IsType<Dictionary<string, object?>>(Assert.Single(open));
        Assert.Equal("h2", entry["questionId"]);
        Assert.Equal("2026-01-01T12:00:35.000Z", entry["deadlineAt"]);
    }

    [Fact]
    public void GiaiMa_AllEightHintsResolved_StillPlaysTheGiaiMaScreenWithTheFinalKeywordChance()
    {
        var hints = new[] { "h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8" };
        var state = GiaiMaTurn.StartGiaiMa(["u1"], hints);
        for (var i = 0; i < hints.Length; i++)
        {
            var now = DateTimeOffset.Parse(T0).AddSeconds(i * 20).UtcDateTime
                .ToString("yyyy-MM-ddTHH:mm:ss.fffZ");
            state = GiaiMaTurn.StartWindow(GiaiMaTurn.PickHint(state, hints[i]), now);
            state = GiaiMaTurn.ResolveOpenHint(state,
                new Dictionary<string, bool> { ["u1"] = true });
        }
        var armed = GiaiMaTurn.StartKeywordCountdown(state, "2026-01-01T12:03:00.000Z");

        var view = LiveView.BuildPlayerView(new LiveView.ViewInput(
            "m1", "giai-ma", 1, "2026-01-01T12:03:00.000Z", "u1", armed, []));

        Assert.Equal("hints", view["stage"]);
        Assert.Empty(Assert.IsType<List<object?>>(view["open"]));
        Assert.Equal("2026-01-01T12:03:15.000Z", view["keywordDeadlineAt"]);
        Assert.False((bool)view["keywordCountdownClosed"]!);
    }

    [Fact]
    public void FourViews_KeepEveryWireKey()
    {
        var keys = new HashSet<string>();

        CollectPlayerKeys(PlayerView("giai-ma", GiaiMa()), keys);
        CollectConsoleKeys("giai-ma", GiaiMa(), keys);

        CollectPlayerKeys(PlayerView("but-pha", ButPha()), keys);
        CollectConsoleKeys("but-pha", ButPha(), keys);

        CollectPlayerKeys(PlayerView("khoi-dong", KhoiDongRieng()), keys);
        CollectPlayerKeys(PlayerView("khoi-dong", KhoiDongChung()), keys);
        CollectConsoleKeys("khoi-dong", KhoiDongChung(), keys);

        var veDichView = PlayerView("ve-dich", VeDich());
        CollectPlayerKeys(veDichView, keys);
        CollectConsoleKeys("ve-dich", VeDich(), keys);

        Assert.All(WireKeys, key => Assert.Contains(key, keys));

        var console = LiveFacts.ConsoleFacts("ve-dich", Raw(VeDich()), T0);
        Assert.NotNull(console);
        Assert.Equal(RuleBatches.VeDich.PickCount, Assert.IsType<int>(console["pickCount"]));

        var oral = Assert.IsType<Dictionary<string, object?>>(
            PlayerView("khoi-dong", KhoiDongRieng())["oral"]);
        Assert.True(oral.ContainsKey("deadlineAt"));

        var open = Assert.IsType<List<object?>>(veDichView["open"]);
        var entry = Assert.IsType<Dictionary<string, object?>>(Assert.Single(open));
        Assert.True(entry.ContainsKey("frozenRemainingMs"));
    }
}
