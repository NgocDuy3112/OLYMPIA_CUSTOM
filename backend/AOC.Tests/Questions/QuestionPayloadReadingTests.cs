using System.Text.Json;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using Xunit;

namespace AOC.Tests.Questions;

public class QuestionPayloadReadingTests
{
    private static QuestionPayload Read(string json)
        => JsonSerializer.Deserialize<QuestionPayload>(json, JsonDefaults.Options)!;

    private static string Write(QuestionPayload payload)
        => JsonSerializer.Serialize(payload, JsonDefaults.Options);

    [Fact]
    public void ReadsAcceptedAnswers()
    {
        var payload = Read("""{"acceptedAnswers":["Hà Nội","Hà nội"]}""");
        var text = Assert.IsType<QuestionPayload.Text>(payload);
        Assert.Equal(["Hà Nội", "Hà nội"], text.AcceptedAnswers);
    }

    [Fact]
    public void ReadsTheKeywordCode()
    {
        var payload = Read("""{"code":"OLYMPIA"}""");
        var keyword = Assert.IsType<QuestionPayload.Keyword>(payload);
        Assert.Equal("OLYMPIA", keyword.Code);
    }

    [Fact]
    public void TakesTheAnswerFromTheCorrectOptionsOfAPreFacePayload()
    {
        var payload = Read("""
            {"options":[{"id":"a","text":"Hà Nội"},{"id":"b","text":"Huế"}],"correctSet":["a"]}
            """);
        var text = Assert.IsType<QuestionPayload.Text>(payload);
        Assert.Equal(["Hà Nội"], text.AcceptedAnswers);
    }

    [Fact]
    public void AnEmptyOrBridgeOnlyPayloadReadsAsAQuestionWithNoAcceptedAnswers()
    {
        Assert.Empty(Assert.IsType<QuestionPayload.Text>(Read("{}")).AcceptedAnswers);
        Assert.Empty(Assert.IsType<QuestionPayload.Text>(Read("""{"type":"ORAL"}""")).AcceptedAnswers);
        Assert.Empty(Assert.IsType<QuestionPayload.Text>(Read("""{"answer":"A"}""")).AcceptedAnswers);
    }

    [Fact]
    public void WritesOnlyTheTwoShapesThatExist()
    {
        Assert.Equal("""{"acceptedAnswers":["a"]}""", Write(new QuestionPayload.Text(["a"])));
        Assert.Equal("""{"code":"abc"}""", Write(new QuestionPayload.Keyword("abc")));
    }

    [Fact]
    public void AMissedChoiceRowStillRoundTripsAsAnAnswerTheDeskCanCorrect()
    {
        var reread = Read(Write(Read("""
            {"acceptedAnswers":["Fe3O4"],"options":[{"id":"a","text":"Fe3O4"}],"correctSet":["a"]}
            """)));
        Assert.Equal(["Fe3O4"], Assert.IsType<QuestionPayload.Text>(reread).AcceptedAnswers);
    }
}
