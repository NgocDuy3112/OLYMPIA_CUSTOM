using System.Text.Json;
using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;
using Xunit;

namespace AOC.Tests.Modules;

// The player screens print the elapsed time with three decimals ("(3.504s)"), so
// the echo the view hands them has to keep three — a one-decimal round would show
// a time the answer never had.
public class SubmissionEchoTests
{
    private const string Now = "2026-01-01T12:00:41.000Z";

    private static JsonElement Echo(int answeredMs)
    {
        var state = new ButPhaState
        {
            QuestionIds = ["bp-1", "bp-2", "bp-3", "bp-4"],
            QuestionRevealedAt = "2026-01-01T12:00:10.000Z",
            Window = AnswerWindow.TypedEveryone(30).OpenFor("2026-01-01T12:00:10.000Z", 30)
        };
        var submitted = new List<SubmittedAnswerRow>
        {
            new("bp-1", null, answeredMs, new AnswerValue.Text("Hà Nội"))
        };

        var view = LiveView.BuildPlayerView(new LiveView.ViewInput(
            "m1", "but-pha", 1, Now, "u1", state, submitted));

        var me = Assert.IsType<Dictionary<string, object?>>(view["me"]);
        return JsonDefaults.Serialize(me["mySubmission"]);
    }

    [Fact]
    public void The_elapsed_time_keeps_three_decimals()
    {
        var echo = Echo(3504);

        Assert.Equal(3.504, echo.GetProperty("elapsedS").GetDouble(), 10);
    }

    [Fact]
    public void A_millisecond_stays_a_millisecond()
    {
        var echo = Echo(1);

        Assert.Equal(0.001, echo.GetProperty("elapsedS").GetDouble(), 10);
    }
}
