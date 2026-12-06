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
using AOC.Domain.Gameplay;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class LiveScoreBoardSnapshotTests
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

    private static MatchEntity MatchWith(Guid first, Guid second) => new()
    {
        Id = Guid.NewGuid(),
        StageId = "s1",
        Label = "Vòng 1",
        Status = MatchStatus.LIVE,
        PlayersList =
        [
            new Seat { Kind = "user", UserId = first.ToString(), Seed = 1 },
            new Seat { Kind = "user", UserId = second.ToString(), Seed = 2 }
        ],
        RoundConfigsMap = new Dictionary<string, RoundConfig>(),
        QuestionsList = []
    };

    private static LiveReader.LiveSnapshot SnapshotWith(params (Guid Player, int Correct)[] correct) => new(
        7,
        "ve-dich",
        JsonSerializer.SerializeToElement(new { }, JsonApi.Options),
        [],
        new TieBreakState
        {
            Players = correct.Select(entry => entry.Player.ToString()).ToList(),
            Correct = correct.ToDictionary(entry => entry.Player.ToString(), entry => entry.Correct)
        });

    private static AOCDbContext CountedDb(LiveRowQueries counter) => new(
        new DbContextOptionsBuilder<AOCDbContext>()
            .Configure(AuthTestDb.ConnectionString())
            .AddInterceptors(counter)
            .Options);

    /// <summary>The table only carries seats whose account exists; these tests need real rows.</summary>
    private static async Task SeatUsersAsync(AOCDbContext db, params Guid[] ids)
    {
        var now = DateTime.UtcNow;
        foreach (var id in ids)
        {
            db.Users.Add(new UserEntity
            {
                Id = id,
                Role = UserRole.PLAYER,
                Username = $"score-{id.ToString("N")[..12]}",
                DisplayName = "Seat",
                CreatedAt = now,
                UpdatedAt = now
            });
        }
        await db.SaveChangesAsync();
    }

    private static LiveService ServiceFor(AOCDbContext db)
    {
        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var matches = new MatchesService(db, new MatchAssemblyService(db));
        var reader = new LiveReader(db);
        var tieBreak = new TieBreakService(db, new QuestionReadStore(db), reader, hub);
        return new LiveService(db, reader, hub, matches, tieBreak, NullLogger<LiveService>.Instance);
    }

    [DbFact]
    public async Task Score_table_does_not_read_the_live_row_again()
    {
        await AuthTestDb.EnsureSchemaAsync();

        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        var counter = new LiveRowQueries();
        await using var db = CountedDb(counter);
        await SeatUsersAsync(db, first, second);

        var board = await ServiceFor(db).ScoreTableAsync(
            MatchWith(first, second), SnapshotWith((first, 1), (second, 0)));

        Assert.Empty(counter.Commands);
        Assert.Equal([first.ToString(), second.ToString()], board.Rows.Select(row => row.Id));
        Assert.All(board.Rows, row => Assert.Equal(0, row.Points));
    }

    [DbFact]
    public async Task Score_table_carries_the_tiebreak_of_the_given_snapshot()
    {
        await AuthTestDb.EnsureSchemaAsync();

        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        await using var db = CountedDb(new LiveRowQueries());
        await SeatUsersAsync(db, first, second);

        var board = await ServiceFor(db).ScoreTableAsync(
            MatchWith(first, second), SnapshotWith((first, 1), (second, 0)));

        Assert.NotNull(board.TieBreak);
        Assert.Equal(2, board.TieBreak!.Count);
        Assert.Equal(1, board.TieBreak[first.ToString()]);
        Assert.Equal(0, board.TieBreak[second.ToString()]);
    }

    [DbFact]
    public async Task Score_table_of_a_match_without_live_state_has_no_tiebreak()
    {
        await AuthTestDb.EnsureSchemaAsync();

        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        await using var db = CountedDb(new LiveRowQueries());
        await SeatUsersAsync(db, first, second);

        var board = await ServiceFor(db).ScoreTableAsync(MatchWith(first, second), null);

        Assert.Null(board.TieBreak);
        Assert.Equal(2, board.Rows.Count);
    }
}
