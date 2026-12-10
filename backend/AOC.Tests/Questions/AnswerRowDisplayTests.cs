using AOC.Api.Shared;
using AOC.Domain.Contracts;
using Xunit;

namespace AOC.Tests.Questions;

public class AnswerRowDisplayTests
{
    [Fact]
    public void TextValue_ShowsTheTypedAnswer()
    {
        Assert.Equal("Hà Nội", QuestionView.AnswerRowDisplay(new AnswerValue.Text("Hà Nội"), null));
    }

    [Fact]
    public void BlankText_ShowsNothing()
    {
        Assert.Null(QuestionView.AnswerRowDisplay(new AnswerValue.Text("   "), null));
    }

    [Fact]
    public void PickedWithoutQuestion_FallsBackToRawIds()
    {
        Assert.Equal("a, b", QuestionView.AnswerRowDisplay(new AnswerValue.Picked(["a", "b"]), null));
    }

    [Fact]
    public void PickedShowsTheValuesItCarries()
    {
        Assert.Equal("a, b", QuestionView.AnswerRowDisplay(new AnswerValue.Picked(["a", "b"]), null));
    }

    [Fact]
    public void OralValue_HasNoTextToShow()
    {
        Assert.Null(QuestionView.AnswerRowDisplay(new AnswerValue.Oral(), null));
    }
}
