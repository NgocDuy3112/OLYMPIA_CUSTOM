using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Standings;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using AOC.Tests.Modules;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// Q2 made <c>matches.scheduled_at</c> nullable. Standings and the group tables order matches by
/// it, and PostgreSQL sorts NULLs first — so without an explicit "nulls last" an unscheduled match
/// would float to the top of every stage and silently reorder the table build.
/// </summary>
public class StandingsNullScheduleTests : IDisposable
{
    private readonly McpToolHarness harness = McpToolHarness.Open();

    private async Task<(Guid TournamentId, Guid ScheduledId, Guid UnscheduledId)> SeedAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var ownerId = await harness.SeedUserAsync(UserRole.ADMIN);
        var tournamentId = await harness.SeedTournamentAsync(ownerId, Visibility.PRIVATE, "but-pha");

        var scheduledId = await harness.SeedMatchAsync(tournamentId, MatchStatus.FINISHED);
        var unscheduledId = await harness.SeedMatchAsync(tournamentId, MatchStatus.FINISHED);

        var now = DateTime.UtcNow;
        var matches = await harness.Db.Matches.Where(m => m.TournamentId == tournamentId).ToListAsync();
        matches.Single(m => m.Id == scheduledId).ScheduledAt = new DateTime(2026, 12, 5, 9, 0, 0, DateTimeKind.Utc);
        // A finished match that nobody bothered to schedule: the row the sort must push last.
        matches.Single(m => m.Id == unscheduledId).ScheduledAt = null;
        await harness.Db.SaveChangesAsync();

        foreach (var matchId in new[] { scheduledId, unscheduledId })
            harness.Db.MatchResults.Add(new MatchResultEntity
            {
                MatchId = matchId,
                TournamentId = tournamentId,
                Results = JsonSerializer.SerializeToElement(Array.Empty<object>()),
                ComputedAt = now
            });
        await harness.Db.SaveChangesAsync();

        return (tournamentId, scheduledId, unscheduledId);
    }

    [DbFact]
    public async Task An_unscheduled_match_is_read_last_and_does_not_break_the_build()
    {
        var (tournamentId, scheduledId, unscheduledId) = await SeedAsync();

        var service = new StandingsService(harness.Db);
        var rows = await service.TournamentMatchesAsync(tournamentId);

        Assert.Equal([scheduledId.ToString(), unscheduledId.ToString()],
            rows.Select(row => row.MatchId));
    }

    [DbFact]
    public async Task The_group_tables_survive_an_unscheduled_match()
    {
        await SeedAsync();
        using var check = AuthTestDb.OpenDb();

        // The shipped group-table path must not throw on a NULL schedule (it used to be
        // impossible by schema; now it is a normal row).
        var service = new GroupTablesService(check);
        var tables = await service.GetGroupTablesAsync((await TournamentOfAsync(check)).ToString());

        Assert.NotNull(tables);
    }

    private async Task<Guid> TournamentOfAsync(AOC.Infrastructure.Data.AOCDbContext db)
        => await db.Matches.AsNoTracking().Select(m => m.TournamentId).FirstAsync();

    public void Dispose() => harness.Dispose();
}
