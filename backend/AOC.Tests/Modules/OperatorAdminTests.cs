using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Modules.Admin;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class OperatorAdminTests
{
    private sealed record Seeded(Guid AdminId, Guid OperatorId);

    private static AdminService Service(AOCDbContext db) => new(db, new SessionTokens());

    private static async Task<Seeded> SeedAsync(AOCDbContext db)
    {
        var now = DateTime.UtcNow;
        var admin = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.ADMIN,
            Username = $"admin-{Guid.NewGuid():N}"[..20],
            DisplayName = "Admin",
            CreatedAt = now,
            UpdatedAt = now
        };
        var operatorRow = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.OPERATOR,
            Username = $"op-{Guid.NewGuid():N}"[..20],
            DisplayName = "Ca đêm",
            Email = $"{Guid.NewGuid():N}@staff.test",
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.AddRange(admin, operatorRow);
        await db.SaveChangesAsync();
        return new Seeded(admin.Id, operatorRow.Id);
    }

    private static JsonElement Body(object value) => JsonSerializer.SerializeToElement(value);

    [DbFact]
    public async Task Update_rewrites_the_fields_an_admin_manages()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        // The test schema outlives a run: a username has to be unique in the whole table.
        var username = $"ca.dem.{Guid.NewGuid():N}"[..20];
        var updated = await Service(db).UpdateOperatorAsync(seeded.OperatorId,
            Body(new { username, displayName = "Ca đêm 2", email = "" }));

        Assert.Equal(username, updated.Username);
        Assert.Equal("Ca đêm 2", updated.DisplayName);
        Assert.Null(updated.Email);

        db.ChangeTracker.Clear();
        var row = await db.Users.AsNoTracking().FirstAsync(u => u.Id == seeded.OperatorId);
        Assert.Equal(username, row.Username);
        Assert.Equal("Ca đêm 2", row.DisplayName);
        Assert.Null(row.Email);
    }

    [DbFact]
    public async Task Update_only_targets_operator_accounts()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        var error = await Assert.ThrowsAsync<ApiException>(() =>
            Service(db).UpdateOperatorAsync(seeded.AdminId, Body(new { displayName = "x" })));

        Assert.Equal(404, error.Status);
    }

    [DbFact]
    public async Task Delete_removes_the_account_and_leaves_what_it_authored_with_the_admin()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        var question = new QuestionBankEntity
        {
            Id = Guid.NewGuid(),
            Kind = QuestionKind.TEXT,
            QuestionText = "câu do operator viết",
            Payload = JsonSerializer.SerializeToElement(new { }),
            Status = QuestionStatus.PUBLISHED,
            Tags = ["khoi-dong:rieng"],
            CreatedBy = seeded.OperatorId,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        db.QuestionBank.Add(question);
        await db.SaveChangesAsync();

        await Service(db).DeleteOperatorAsync(seeded.OperatorId, seeded.AdminId);

        db.ChangeTracker.Clear();
        Assert.False(await db.Users.AsNoTracking().AnyAsync(u => u.Id == seeded.OperatorId));
        var kept = await db.QuestionBank.AsNoTracking().FirstAsync(q => q.Id == question.Id);
        Assert.Equal(seeded.AdminId, kept.CreatedBy);
    }

    [DbFact]
    public async Task Delete_refuses_an_operator_that_still_owns_a_tournament()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        db.Tournaments.Add(new TournamentEntity
        {
            Id = Guid.NewGuid(),
            Name = "Cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = seeded.OperatorId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new { }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<ApiException>(() =>
            Service(db).DeleteOperatorAsync(seeded.OperatorId, seeded.AdminId));

        Assert.Equal(409, error.Status);
        Assert.Contains("giải đấu", error.Message);
        Assert.True(await db.Users.AsNoTracking().AnyAsync(u => u.Id == seeded.OperatorId));
    }

    [DbFact]
    public async Task Delete_refuses_an_account_with_match_history()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db);

        var tournamentId = Guid.NewGuid();
        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Cup lịch sử",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = seeded.AdminId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new { }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        var matchId = Guid.NewGuid();
        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = DateTime.UtcNow,
            Label = "Vòng 1",
            Status = MatchStatus.FINISHED,
            Players = JsonDefaults.Serialize(Array.Empty<Seat>()),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(Array.Empty<MatchQuestion>()),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        db.MatchStats.Add(new MatchStatEntity
        {
            MatchId = matchId,
            TournamentId = tournamentId,
            RoundId = "khoi-dong",
            QuestionId = Guid.NewGuid(),
            UserId = seeded.OperatorId,
            Answered = true
        });
        await db.SaveChangesAsync();

        var error = await Assert.ThrowsAsync<ApiException>(() =>
            Service(db).DeleteOperatorAsync(seeded.OperatorId, seeded.AdminId));

        Assert.Equal(409, error.Status);
        Assert.Contains("lịch sử thi đấu", error.Message);
    }
}
