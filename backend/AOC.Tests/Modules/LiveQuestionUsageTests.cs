using System.Text.Json;
using AOC.Api.Http;
using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using Xunit;

namespace AOC.Tests.Modules;

public class LiveQuestionUsageTests
{
    private const string T0 = "2026-01-01T00:00:00.000Z";

    private static JsonElement Raw(object state) => JsonSerializer.SerializeToElement(state, JsonApi.Options);

    [Fact]
    public void A_waiting_round_has_played_nothing()
    {
        Assert.Empty(LiveQuestionUsage.InPlay("ve-dich", JsonSerializer.SerializeToElement(new { }), null));
        Assert.Empty(LiveQuestionUsage.InPlay("ve-dich",
            JsonSerializer.SerializeToElement(new { waiting = true }), null));
    }

    [Fact]
    public void Ve_dich_counts_the_played_questions_and_the_turn_it_is_staging()
    {
        var state = new VeDichState
        {
            Phase = 2,
            Played = [new VeDichQuestion { Id = "p1", Value = 20 }],
            TurnQuestions = [new VeDichQuestion { Id = "t1", Value = 30 }],
            PendingPicks = [new VeDichQuestion { Id = "t2", Value = 30 }]
        };

        var used = LiveQuestionUsage.InPlay("ve-dich", Raw(state), null);

        Assert.Equal(["p1", "t1", "t2"], used.Order(StringComparer.Ordinal).ToList());
    }

    [Fact]
    public void Giai_ma_counts_the_picked_hints_the_open_hint_and_the_keyword_once_its_window_opens()
    {
        var state = new GiaiMaState
        {
            HintIds = ["h1", "h2", "h3"],
            Picked = ["h1"],
            OpenHint = "h2"
        };

        Assert.Equal(["h1", "h2"], LiveQuestionUsage.InPlay("giai-ma", Raw(state), "kw").Order().ToList());

        var keywordOpen = state with { KeywordClosesAt = T0 };
        Assert.Equal(["h1", "h2", "kw"], LiveQuestionUsage.InPlay("giai-ma", Raw(keywordOpen), "kw").Order().ToList());
    }

    [Fact]
    public void But_pha_counts_what_it_has_passed_and_the_question_it_has_revealed()
    {
        var state = new ButPhaState
        {
            QuestionIds = ["b1", "b2", "b3", "b4"],
            Cursor = 1,
            QuestionRevealedAt = T0
        };

        Assert.Equal(["b1", "b2"], LiveQuestionUsage.InPlay("but-pha", Raw(state), null).Order().ToList());
    }

    [Fact]
    public void Khoi_dong_counts_each_run_up_to_its_cursor_and_the_public_round_index()
    {
        var state = new KhoiDongState
        {
            Flow = Flow.chung,
            Phase2 = new Phase2State { QuestionIds = ["c1", "c2", "c3"], Index = 1 }
        };

        Assert.Equal(["c1", "c2"], LiveQuestionUsage.InPlay("khoi-dong", Raw(state), null).Order().ToList());

        var rieng = new KhoiDongState
        {
            Flow = Flow.rieng,
            Runs = new Dictionary<string, Phase1State>
            {
                ["u1"] = new() { QuestionIds = ["k1", "k2", "k3"], Cursor = 2 }
            }
        };

        Assert.Equal(["k1", "k2"], LiveQuestionUsage.InPlay("khoi-dong", Raw(rieng), null).Order().ToList());
    }
}
