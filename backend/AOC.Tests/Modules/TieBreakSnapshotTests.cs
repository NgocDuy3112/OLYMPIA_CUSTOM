using System.Data.Common;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Api.Modules.Live;
using AOC.Api.Modules.Live.TieBreak;
using AOC.Api.Modules.Matches;
using AOC.Api.Modules.Questions.Reads;
using AOC.Api.Realtime;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class TieBreakSnapshotTests
{
    private sealed class LiveRowQueries : DbCommandInterceptor
    {
        private readonly List<string> commands = [];

        public IReadOnlyList<string> Commands
        {
            get { lock (commands) return commands.ToList(); }
        }

        public override InterceptionResult<DbDataReader> ReaderExecuting(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
        {
            Record(command);
            return result;
        }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData,
            InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Record(command);
            return ValueTask.FromResult(result);
        }

        private void Record(DbCommand command)
        {
            if (!command.CommandText.Contains("match_live")) return;
            lock (commands) commands.Add(command.CommandText);
        }
    }

    private sealed record Seats(Guid First, Guid Second, Guid MatchId, Guid QuestionId);

    private static AOCDbContext CountedDb(LiveRowQueries counter) => new(
        new DbContextOptionsBuilder<AOCDbContext>()
            .Configure(AuthTestDb.ConnectionString())
            .AddInterceptors(counter)
            .Options);

    private static LiveService ServiceFor(AOCDbContext db)
    {
        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var matches = new MatchesService(db, new MatchAssemblyService(db));
        var reader = new LiveReader(db);
        var tieBreak = new TieBreakService(db, new QuestionReadStore(db), reader, hub);
        return new LiveService(db, reader, hub, matches, tieBreak, NullLogger<LiveService>.Instance);
    }

    private static TieBreakService TieBreakFor(AOCDbContext db) => new(
        db, new QuestionReadStore(db), new LiveReader(db),
        new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance));

    private static LiveReader.LiveSnapshot SnapshotWith(TieBreakState tieBreak) => new(
        7,
        "ve-dich",
        JsonSerializer.SerializeToElement(new { }, JsonApi.Options),
        [],
        tieBreak);

    private static async Task<Seats> SeedAsync(bool withLiveRow)
    {
        await AuthTestDb.EnsureSchemaAsync();
        await using var db = AuthTestDb.OpenDb();

        var now = DateTime.UtcNow;
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        var questionId = Guid.NewGuid();
        var matchId = Guid.NewGuid();

        db.Users.AddRange(
            new UserEntity
            {
                Id = first,
                Role = UserRole.PLAYER,
                Username = $"tiebreak-a-{Guid.NewGuid():N}"[..20],
                DisplayName = "An",
                CreatedAt = now,
                UpdatedAt = now
            },
            new UserEntity
            {
                Id = second,
                Role = UserRole.PLAYER,
                Username = $"tiebreak-b-{Guid.NewGuid():N}"[..20],
                DisplayName = "Bình",
                CreatedAt = now,
                UpdatedAt = now
            });
        await db.SaveChangesAsync();

        db.QuestionBank.Add(new QuestionBankEntity
        {
            Id = questionId,
            Kind = QuestionKind.KEYWORD,
            QuestionText = "Câu tie-break",
            Payload = JsonDefaults.Serialize(new QuestionPayload.Keyword("ABC")),
            CreatedBy = first,
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var tournamentId = Guid.NewGuid();
        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Tie-break cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            OwnerId = first,
            Rounds = JsonDefaults.Serialize(new[]
            {
                new TournamentRound { Id = "ve-dich", Name = "ve-dich", Order = 1, Chart = "bars" }
            }),
            Format = JsonDefaults.Serialize(new { }),
            Stages = JsonDefaults.Serialize(new object[] { }),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Vòng 1",
            Status = MatchStatus.LIVE,
            Players = JsonDefaults.Serialize(new[]
            {
                new Seat { Kind = "user", UserId = first.ToString(), Seed = 0 },
                new Seat { Kind = "user", UserId = second.ToString(), Seed = 1 }
            }),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(Array.Empty<MatchQuestion>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        if (withLiveRow)
        {
            var tieBreak = TieBreakTurn.StartTieBreak(
                [first.ToString(), second.ToString()], [questionId.ToString()]);
            db.MatchLive.Add(new MatchLiveEntity
            {
                MatchId = matchId,
                Version = 4,
                RoundId = "ve-dich",
                State = JsonSerializer.SerializeToElement(new { waiting = true }, JsonApi.Options),
                Archive = JsonSerializer.SerializeToElement(new { }),
                Tiebreak = JsonSerializer.SerializeToElement(tieBreak, JsonApi.Options),
                UpdatedAt = now
            });
            await db.SaveChangesAsync();
        }

        return new Seats(first, second, matchId, questionId);
    }

    private static TieBreakState TieBreakOf(Seats seats)
        => TieBreakTurn.StartTieBreak(
            [seats.First.ToString(), seats.Second.ToString()],
            [seats.QuestionId.ToString()]);

    [DbFact]
    public async Task Tie_break_view_does_not_read_the_live_row_again()
    {
        var seats = await SeedAsync(withLiveRow: false);
        var counter = new LiveRowQueries();
        await using var db = CountedDb(counter);

        var view = await TieBreakFor(db).ViewAsync(
            seats.MatchId, SnapshotWith(TieBreakOf(seats)), seats.First);

        Assert.Empty(counter.Commands);
        Assert.NotNull(view);
        Assert.Equal(7, view!.Version);
        Assert.Equal(["An", "Bình"], view.Players.Select(player => player.DisplayName));
        Assert.Equal("Câu tie-break", view.Question?.QuestionText);
    }

    [DbFact]
    public async Task Tie_break_view_reads_the_row_once_when_no_snapshot_is_given()
    {
        var seats = await SeedAsync(withLiveRow: true);
        var counter = new LiveRowQueries();
        await using var db = CountedDb(counter);

        var view = await TieBreakFor(db).ViewAsync(seats.MatchId, seats.First);

        Assert.Single(counter.Commands);
        Assert.NotNull(view);
        Assert.Equal(4, view!.Version);
    }

    [DbFact]
    public async Task Player_view_reads_the_live_row_once_while_a_tie_break_runs()
    {
        var seats = await SeedAsync(withLiveRow: true);
        var counter = new LiveRowQueries();
        await using var db = CountedDb(counter);

        var view = await ServiceFor(db).PlayerViewOfAsync(seats.MatchId, seats.First);

        Assert.Single(counter.Commands);
        Assert.Equal("lobby", view["stage"]);
        Assert.IsType<TieBreakView>(view["tiebreak"]);
    }
}
