using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Api.Modules.Live;
using AOC.Api.Realtime;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class VeDichBuzzFlowTests
{
    private static string Iso(DateTime at) => at.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ");

    private sealed record Fixture(McpToolHarness Harness, Guid TournamentId, Guid MatchId, Guid Answerer, Guid Rival);

    /// <summary>A phase-2 question whose answer clock already ran out — the state the
    /// console sees right before it opens the buzz window.</summary>
    private static VeDichState SpentClock(Guid answerer, Guid rival, Guid questionId, DateTime now)
        => new()
        {
            Phase = 2,
            Players =
            [
                new VeDichPlayerState { Id = answerer.ToString(), Powers = PowerSet.Fresh() },
                new VeDichPlayerState { Id = rival.ToString(), Powers = PowerSet.Fresh() }
            ],
            SelectedPlayerId = answerer.ToString(),
            PendingPicks = [new VeDichQuestion { Id = questionId.ToString(), Value = 20 }],
            Open = new OpenQuestion
            {
                Question = new VeDichQuestion { Id = questionId.ToString(), Value = 20 },
                Answerer = answerer.ToString(),
                Window = AnswerWindow.OralCurrentTurn(answerer.ToString())
                    .OpenFor(Iso(now.AddSeconds(-40)), 30),
                Revealed = true
            }
        };

    private static async Task<Fixture> SeedAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var harness = McpToolHarness.Open();
        var operatorId = await harness.SeedUserAsync(UserRole.OPERATOR);
        var answerer = await harness.SeedUserAsync(UserRole.PLAYER);
        var rival = await harness.SeedUserAsync(UserRole.PLAYER);
        var tournamentId = await harness.SeedTournamentAsync(operatorId, Visibility.PRIVATE, "ve-dich");
        var matchId = await harness.SeedMatchAsync(tournamentId, MatchStatus.LIVE);
        await harness.SeedSeatAsync(matchId, answerer);
        await harness.SeedSeatAsync(matchId, rival);
        await harness.SeedLiveAsync(matchId, 3, "ve-dich");

        var questionId = Guid.NewGuid();
        var question = new MatchQuestion
        {
            Id = questionId.ToString(),
            RoundId = "ve-dich",
            TurnId = "rieng",
            Position = 0,
            Mode = QuestionMode.text,
            Kind = QuestionKind.TEXT,
            QuestionText = "Câu 20",
            Points = 20,
            Payload = new QuestionPayload.Text(["đáp án"]),
            SourceId = questionId.ToString()
        };
        var match = await harness.Db.Matches.FirstAsync(m => m.Id == matchId);
        match.Questions = JsonDefaults.Serialize(new List<MatchQuestion> { question });
        await harness.Db.SaveChangesAsync();

        var live = await harness.Db.MatchLive.FirstAsync(l => l.MatchId == matchId);
        live.State = JsonSerializer.SerializeToElement(
            SpentClock(answerer, rival, questionId, DateTime.UtcNow), JsonApi.Options);
        await harness.Db.SaveChangesAsync();
        harness.Db.ChangeTracker.Clear();

        return new Fixture(harness, tournamentId, matchId, answerer, rival);
    }

    [DbFact]
    public async Task TheOtherPlayerSeesTheBuzzButtonForTheWholeBuzzWindowAndItsPressIsRecorded()
    {
        var f = await SeedAsync();
        using var harness = f.Harness;

        var operatorId = await harness.Db.Users
            .Where(u => u.Role == UserRole.OPERATOR)
            .Select(u => u.Id)
            .FirstAsync();

        // The console presses "Mở chuông".
        await harness.Live.ApplyLiveActionAsync(
            f.TournamentId, f.MatchId, 3, new LiveAction.VeDichCloseCurrentAnswer(), operatorId);

        var rivalView = await harness.Live.PlayerViewOfAsync(f.MatchId, f.Rival);
        var me = Assert.IsType<Dictionary<string, object?>>(rivalView["me"]);
        Assert.Equal(true, me["canBuzz"]);

        var entry = Assert.IsType<Dictionary<string, object?>>(
            Assert.IsType<List<object?>>(rivalView["open"])[0]);
        var deadline = Assert.IsType<string>(entry["deadlineAt"]);
        var opensIn = DateTimeOffset.Parse(deadline) - DateTimeOffset.UtcNow;
        Assert.InRange(opensIn.TotalSeconds, 3.0, 5.0);

        // The press lands: the rival is the recorded buzzer.
        var db = harness.Db;
        var hub = harness.Hub;
        var submit = new SubmitService(
            db,
            new LiveReader(db),
            new DraftWriter(db),
            hub,
            new DraftAuditStore(db, NullLogger<DraftAuditStore>.Instance,
                new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance)));

        await submit.SubmitVeDichCommandAsync(f.MatchId, f.Rival, "buzz");

        db.ChangeTracker.Clear();
        var stored = JsonDocument.Parse(
            db.MatchLive.AsNoTracking().First(l => l.MatchId == f.MatchId).State.GetRawText());
        var window = stored.RootElement.GetProperty("open").GetProperty("window");
        Assert.Equal(f.Rival.ToString(), window.GetProperty("buzzer").GetString());
    }

    [DbFact]
    public async Task TheAnswererNeverSeesTheBuzzButton()
    {
        var f = await SeedAsync();
        using var harness = f.Harness;
        var operatorId = await harness.Db.Users
            .Where(u => u.Role == UserRole.OPERATOR)
            .Select(u => u.Id)
            .FirstAsync();

        await harness.Live.ApplyLiveActionAsync(
            f.TournamentId, f.MatchId, 3, new LiveAction.VeDichCloseCurrentAnswer(), operatorId);

        var answererView = await harness.Live.PlayerViewOfAsync(f.MatchId, f.Answerer);
        var me = Assert.IsType<Dictionary<string, object?>>(answererView["me"]);
        Assert.Equal(false, me["canBuzz"]);
    }
}
