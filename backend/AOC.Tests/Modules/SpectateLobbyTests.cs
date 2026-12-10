using System.Text.Json;
using AOC.Api.Modules.Live;
using Xunit;

namespace AOC.Tests.Modules;

public class SpectateLobbyTests
{
    private static JsonElement AsJson(Dictionary<string, object?> view)
        => JsonSerializer.SerializeToElement(view, new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Fact]
    public void TheLedGetsAViewItCanDrawBeforeAnyRoundStarts()
    {
        var matchId = Guid.NewGuid();

        var json = AsJson(LiveService.SpectateLobby(matchId, []));

        Assert.Equal(matchId.ToString(), json.GetProperty("matchId").GetString());
        Assert.Equal("", json.GetProperty("roundId").GetString());
        Assert.Equal("waiting", json.GetProperty("stage").GetString());
        Assert.Equal(0, json.GetProperty("version").GetInt32());
        Assert.Equal(JsonValueKind.Array, json.GetProperty("open").ValueKind);
        Assert.Equal(JsonValueKind.Array, json.GetProperty("table").ValueKind);
        Assert.False(json.GetProperty("roundEnded").GetBoolean());
    }

    [Fact]
    public void TheLobbyCarriesTheLineupSoTheLedShowsWhoIsOnStage()
    {
        var table = new List<RankedScore>
        {
            new("u1", "An", 0, 1),
            new("u2", "Bình", 0, 2)
        };

        var json = AsJson(LiveService.SpectateLobby(Guid.NewGuid(), table));

        var rows = json.GetProperty("table").EnumerateArray().ToList();
        Assert.Equal(2, rows.Count);
        Assert.Equal("An", rows[0].GetProperty("displayName").GetString());
        Assert.Equal("u2", rows[1].GetProperty("id").GetString());
    }

    [Fact]
    public void TheLobbyCarriesTheFieldNamesTheScreenDereferences()
    {
        var json = AsJson(LiveService.SpectateLobby(Guid.NewGuid(), []));

        var names = json.EnumerateObject().Select(property => property.Name).ToHashSet();

        Assert.Contains("open", names);
        Assert.Contains("table", names);
        Assert.Contains("stage", names);
        Assert.DoesNotContain("me", names);
    }
}
