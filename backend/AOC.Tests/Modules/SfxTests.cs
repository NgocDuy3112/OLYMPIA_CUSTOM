using System.Text.Json;
using System.Text.RegularExpressions;
using AOC.Api.Modules.Live;
using AOC.Api.Realtime;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace AOC.Tests.Modules;

public class SfxTests
{
    private static readonly JsonElement Empty = JsonSerializer.SerializeToElement(new { });

    private static OpenQuestion Open(int value, AnswerMode mode = AnswerMode.Oral,
        PowerKind? power = null, string? openedAt = "2026-01-01T00:00:00.000Z") => new()
    {
        Question = new VeDichQuestion { Id = "q1", Value = value },
        Answerer = "a",
        Power = power,
        Revealed = true,
        Window = WindowFor(value, mode, power, openedAt)
    };

    private static AnswerWindow WindowFor(int value, AnswerMode mode, PowerKind? power, string? openedAt)
    {
        if (mode == AnswerMode.Oral)
        {
            var oral = AnswerWindow.OralCurrentTurn("a");
            return openedAt is null
                ? oral
                : oral.OpenFor(openedAt, RoundRules.VeDichClockSeconds(RuleBatches.VeDich, value)!.Value);
        }

        var seconds = RuleBatches.VeDich.BuzzWindowS;
        var buzz = AnswerWindow.BuzzOthers(seconds, "a");
        return openedAt is null ? buzz : buzz.OpenFor(openedAt, seconds);
    }

    private static JsonElement StateFor(OpenQuestion? open) =>
        JsonSerializer.SerializeToElement(new VeDichState
        {
            Open = open
        })!;

    [Fact]
    public void KhoiDong_Lifecycle()
    {
        Assert.Equal("kd_bat_dau.ogg", Sfx.FileFor(new LiveAction.KhoiDongStart(1), Empty, "khoi-dong"));
        Assert.Equal("kd_mo_cau_hoi.mp3", Sfx.FileFor(new LiveAction.KhoiDongNextQuestion(), Empty, "khoi-dong"));
        Assert.Equal(null, Sfx.FileFor(new LiveAction.KhoiDongSetTurn("u1"), Empty, "khoi-dong"));
        Assert.Equal("kd_40s.mp3", Sfx.FileFor(new LiveAction.KhoiDongStartClock(), Empty, "khoi-dong"));
        Assert.Equal("kd_10s.ogg", Sfx.FileFor(new LiveAction.KhoiDongStartWindow(), Empty, "khoi-dong"));
        Assert.Equal("kd_ket_thuc.mp3", Sfx.FileFor(new LiveAction.KhoiDongEndRound(), Empty, "khoi-dong"));
        Assert.Equal("kd_ket_thuc.mp3", Sfx.FileFor(new LiveAction.KhoiDongTimeOutRun(), Empty, "khoi-dong"));
    }

    [Fact]
    public void KhoiDong_Verdicts_SplitIntoDungSai()
    {
        Assert.Equal("kd_dung.mp3", Sfx.FileFor(new LiveAction.KhoiDongJudge("u1", true), Empty, "khoi-dong"));
        Assert.Equal("kd_sai.mp3", Sfx.FileFor(new LiveAction.KhoiDongJudge("u1", false), Empty, "khoi-dong"));
        Assert.Equal("kd_dung.mp3", Sfx.FileFor(new LiveAction.KhoiDongRecordOral(true, 3.2, "u1"), Empty, "khoi-dong"));
        Assert.Equal("kd_sai.mp3", Sfx.FileFor(new LiveAction.KhoiDongRecordOral(false, 3.2, null), Empty, "khoi-dong"));
    }

    [Fact]
    public void GiaiMa_PickAndDemGioAreTwoDifferentSounds()
    {
        Assert.Equal("gm_bat_dau_2.mp3", Sfx.FileFor(new LiveAction.GiaiMaStart([], []), Empty, "giai-ma"));
        Assert.Equal("gm_mo_cau_hoi.ogg", Sfx.FileFor(new LiveAction.GiaiMaOpenHint("q1"), Empty, "giai-ma"));
        Assert.Equal("gm_15s.ogg", Sfx.FileFor(new LiveAction.GiaiMaStartWindow(), Empty, "giai-ma"));
    }

    [Fact]
    public void GiaiMa_OnlyCorrectOutcomesSound()
    {
        Assert.Equal("gm_dung_goi_y.mp3", Sfx.FileFor(
            new LiveAction.GiaiMaResolveHint([("u1", true), ("u2", false)]), Empty, "giai-ma"));
        Assert.Null(Sfx.FileFor(
            new LiveAction.GiaiMaResolveHint([("u1", false), ("u2", false)]), Empty, "giai-ma"));

        Assert.Equal("gm_dung_tu_khoa.mp3", Sfx.FileFor(
            new LiveAction.GiaiMaJudgeKeyword("u1", "q9", true), Empty, "giai-ma"));
        Assert.Null(Sfx.FileFor(
            new LiveAction.GiaiMaJudgeKeyword("u1", "q9", false), Empty, "giai-ma"));
    }

    [Fact]
    public void ButPha_Lifecycle()
    {
        Assert.Equal("bp_bat_dau.mp3", Sfx.FileFor(new LiveAction.ButPhaStart(), Empty, "but-pha"));
        Assert.Equal("bp_mo_cau_hoi.ogg", Sfx.FileFor(new LiveAction.ButPhaOpenQuestion(), Empty, "but-pha"));
        Assert.Equal("bp_30s.ogg", Sfx.FileFor(new LiveAction.ButPhaStartClock(), Empty, "but-pha"));
        Assert.Equal("bp_dung.mp3", Sfx.FileFor(
            new LiveAction.ButPhaFinalize("q1", [("u1", false), ("u2", true)]), Empty, "but-pha"));
        Assert.Null(Sfx.FileFor(
            new LiveAction.ButPhaFinalize("q1", [("u1", false)]), Empty, "but-pha"));
    }

    [Fact]
    public void VeDich_Powers_AreTheirOwnFanfares()
    {
        Assert.Equal("vd_ngoi_sao_hy_vong.mp3", Sfx.FileFor(
            new LiveAction.VeDichDeclarePower("u1", PowerKind.STAR), Empty, "ve-dich"));
        Assert.Null(Sfx.FileFor(
            new LiveAction.VeDichDeclarePower("u1", null), Empty, "ve-dich"));
    }

    [Fact]
    public void VeDich_BuzzRingsItsOwnCue()
    {
        Assert.Equal("vd_buzz.mp3", Sfx.FileFor(
            new LiveAction.VeDichBuzz("u1"), Empty, "ve-dich"));
    }

    [Fact]
    public void VeDich_Verdicts_SplitIntoDungSai()
    {
        Assert.Equal("vd_dung.ogg", Sfx.FileFor(new LiveAction.VeDichJudge("u1", true), Empty, "ve-dich"));
        Assert.Equal("vd_sai.ogg", Sfx.FileFor(new LiveAction.VeDichJudge("u1", false), Empty, "ve-dich"));
    }

    [Fact]
    public void VeDich_A_GradingBatchRingsOnce()
    {
        Assert.Equal("vd_dung.ogg", Sfx.FileFor(
            new LiveAction.VeDichJudgeAll([("u1", false), ("u2", true)]), Empty, "ve-dich"));
        Assert.Equal("vd_sai.ogg", Sfx.FileFor(
            new LiveAction.VeDichJudgeAll([("u1", false), ("u2", false)]), Empty, "ve-dich"));
    }

    [Fact]
    public void VeDich_ClockAnnouncesItsOwnSeconds()
    {
        Assert.Equal("vd_15s.mp3", Sfx.FileFor(
            new LiveAction.VeDichStartClock(), StateFor(Open(20)), "ve-dich"));
        Assert.Equal("vd_45s.mp3", Sfx.FileFor(
            new LiveAction.VeDichPick("u1", "q1"), StateFor(Open(50)), "ve-dich"));

        Assert.Null(Sfx.FileFor(
            new LiveAction.VeDichOpenQuestion("q1"), StateFor(Open(20, openedAt: null)), "ve-dich"));
    }

    [Fact]
    public void VeDich_ThePostAnswerRaceIsFiveSeconds()
    {
        Assert.Equal("vd_5s.mp3", Sfx.FileFor(
            new LiveAction.VeDichCloseCurrentAnswer(), StateFor(Open(30, AnswerMode.Buzz)), "ve-dich"));
        Assert.Equal("vd_5s.mp3", Sfx.FileFor(
            new LiveAction.VeDichStartClock(), StateFor(Open(30, AnswerMode.Buzz)), "ve-dich"));
    }

    [Fact]
    public void VeDich_RevealingAQuestionIsSilent_TheClockPressPlaysTheMusic()
    {
        // §7.4: revealing shows the question; the music starts on "Đếm giờ".
        Assert.Null(Sfx.FileFor(
            new LiveAction.VeDichReveal(),
            StateFor(Open(40, AnswerMode.Buzz, openedAt: null)), "ve-dich"));
        Assert.Null(Sfx.FileFor(
            new LiveAction.VeDichOpenQuestion("q1"),
            StateFor(Open(40, AnswerMode.Buzz, openedAt: null)), "ve-dich"));
    }

    [Fact]
    public void RevealAnswer_TakesTheFaceOfItsRound()
    {
        Assert.Equal("kd_hien_tra_loi.ogg", Sfx.FileFor(new LiveAction.RevealAnswer("q1"), Empty, "khoi-dong"));
        Assert.Equal("gm_hien_tra_loi.ogg", Sfx.FileFor(new LiveAction.RevealAnswer("q1"), Empty, "giai-ma"));
        Assert.Equal("bp_hien_tra_loi.ogg", Sfx.FileFor(new LiveAction.RevealAnswer("q1"), Empty, "but-pha"));
        Assert.Equal("vd_hien_tra_loi.mp3", Sfx.FileFor(new LiveAction.RevealAnswer("q1"), Empty, "ve-dich"));
    }

    [Fact]
    public void TheCueUrlIsASignedGet_TheBucketStaysPrivate()
    {
        var url = Sfx.UrlFor("ping.mp3");
        Assert.NotNull(url);

        var bucket = Environment.GetEnvironmentVariable("S3_BUCKET");
        Assert.Contains($"/{bucket}/sfx/ping.mp3", url);
        Assert.Contains("X-Amz-Signature=", url);
        Assert.Contains("X-Amz-Credential=", url);

        // The SDK signs `Expires = now + 10 min` in whole seconds, so a tick between the
        // two calls turns 600 into 599. A missing or out-of-window value still fails.
        var expires = Regex.Match(url, "[?&]X-Amz-Expires=(\\d+)");
        Assert.True(expires.Success, $"the signed URL carries no X-Amz-Expires: {url}");
        Assert.InRange(int.Parse(expires.Groups[1].Value), 599, 600);
    }

    [Fact]
    public void NavigationAndScoreChanges_AreSilent()
    {
        Assert.Null(Sfx.FileFor(new LiveAction.RoundGoTo("giai-ma"), Empty, "giai-ma"));
        Assert.Null(Sfx.FileFor(new LiveAction.ScoreAdjust("u1", 10, "bonus"), Empty, "giai-ma"));
        Assert.Null(Sfx.FileFor(new LiveAction.GiaiMaCloseHintWindow(), Empty, "giai-ma"));
    }

    /// <summary>One cue, every screen: the buzz a contestant presses rings on the
    /// console, the LED and every contestant tablet of the match.</summary>
    [Fact]
    public async Task EveryScreenOfTheMatchHearsTheSameCue()
    {
        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var console = Capture(hub, "console");
        var spectate = Capture(hub, "spectate");
        var player = Capture(hub, "player");

        await Sfx.BroadcastAsync(hub, "m1", "vd_buzz.mp3");

        foreach (var inbox in new[] { console, spectate, player })
        {
            var frame = Assert.Single(inbox);
            Assert.Equal("sfx", frame["type"]);
            var data = Assert.IsType<Dictionary<string, object?>>(frame["data"]);
            Assert.Equal("vd_buzz.mp3", data["name"]);
            Assert.NotNull(data["url"]);
        }
    }

    [Fact]
    public async Task AStopFrameReachesEveryScreenToo()
    {
        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var console = Capture(hub, "console");
        var player = Capture(hub, "player");

        await Sfx.BroadcastStopAsync(hub, "m1");

        foreach (var inbox in new[] { console, player })
        {
            var frame = Assert.Single(inbox);
            var data = Assert.IsType<Dictionary<string, object?>>(frame["data"]);
            Assert.Equal(true, data["stop"]);
        }
    }

    [Fact]
    public async Task NoCueIsNoFrame()
    {
        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var player = Capture(hub, "player");

        await Sfx.BroadcastAsync(hub, "m1", null);

        Assert.Empty(player);
    }

    private static List<Dictionary<string, object?>> Capture(MatchHubRegistry hub, string kind)
    {
        var inbox = new List<Dictionary<string, object?>>();
        hub.Subscribe("m1", new HubSubscriber("u1", (_, _) => Task.CompletedTask,
            envelope =>
            {
                inbox.Add(envelope);
                return Task.CompletedTask;
            }, kind));
        return inbox;
    }
}
