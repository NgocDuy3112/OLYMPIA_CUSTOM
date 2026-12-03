using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Tournaments;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// `tournaments.discord_guild_id` — the guild the bot mutes/deafens this tournament's
/// contestants in. A snowflake or null (null = the env DISCORD_GUILD_ID applies again).
/// </summary>
public class TournamentDiscordGuildTests
{
    private static async Task<(AOCDbContext Db, Guid TournamentId)> SeededAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var db = AuthTestDb.OpenDb();

        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        db.Users.Add(new UserEntity
        {
            Id = ownerId,
            Role = UserRole.ADMIN,
            Username = "guild-" + Guid.NewGuid().ToString("N")[..8],
            DisplayName = "Owner",
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var tournamentId = Guid.NewGuid();
        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Guild cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new TournamentFormat { CompetitorsPerMatch = 4 }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        // The service re-attaches the row it reads; leave nothing tracked from seeding.
        db.ChangeTracker.Clear();
        return (db, tournamentId);
    }

    private static JsonElement Patch(string json)
        => JsonDocument.Parse(json).RootElement;

    private static async Task<TournamentError> CaptureAsync(Func<Task> action)
    {
        try
        {
            await action();
        }
        catch (TournamentError ex)
        {
            return ex;
        }
        throw new InvalidOperationException("expected a TournamentError");
    }

    [DbFact]
    public async Task Patch_stores_a_valid_snowflake_and_detail_returns_it()
    {
        var (db, tournamentId) = await SeededAsync();
        using (db)
        {
            var service = new TournamentsService(db);
            var row = await service.UpdateTournamentAsync(tournamentId.ToString(),
                Patch("""{"discordGuildId":"123456789012345678"}"""));

            Assert.Equal("123456789012345678", row.DiscordGuildId);

            db.ChangeTracker.Clear();
            var stored = await db.Tournaments.AsNoTracking()
                .FirstAsync(t => t.Id == tournamentId);
            Assert.Equal("123456789012345678", stored.DiscordGuildId);

            var detail = await service.DetailAsync(stored);
            Assert.Equal("123456789012345678", detail.DiscordGuildId);
        }
    }

    [DbFact]
    public async Task Patch_rejects_a_non_snowflake_and_keeps_the_old_value()
    {
        var (db, tournamentId) = await SeededAsync();
        using (db)
        {
            var service = new TournamentsService(db);
            await service.UpdateTournamentAsync(tournamentId.ToString(),
                Patch("""{"discordGuildId":"123456789012345678"}"""));

            // The service attaches the row it read; clear before reading it again.
            db.ChangeTracker.Clear();
            var error = await CaptureAsync(() => service.UpdateTournamentAsync(
                tournamentId.ToString(), Patch("""{"discordGuildId":"not-a-snowflake"}""")));

            Assert.Equal(TournamentErrorCode.VALIDATION, error.Code);
            Assert.Contains(error.Details, d => d.Contains("/discordGuildId"));

            db.ChangeTracker.Clear();
            var stored = await db.Tournaments.AsNoTracking()
                .FirstAsync(t => t.Id == tournamentId);
            Assert.Equal("123456789012345678", stored.DiscordGuildId);
        }
    }

    [DbFact]
    public async Task Patch_with_null_or_an_empty_string_clears_the_guild()
    {
        var (db, tournamentId) = await SeededAsync();
        using (db)
        {
            var service = new TournamentsService(db);
            await service.UpdateTournamentAsync(tournamentId.ToString(),
                Patch("""{"discordGuildId":"123456789012345678"}"""));

            db.ChangeTracker.Clear();
            await service.UpdateTournamentAsync(tournamentId.ToString(),
                Patch("""{"discordGuildId":""}"""));
            db.ChangeTracker.Clear();
            var stored = await db.Tournaments.AsNoTracking()
                .FirstAsync(t => t.Id == tournamentId);
            Assert.Null(stored.DiscordGuildId);

            await service.UpdateTournamentAsync(tournamentId.ToString(),
                Patch("""{"discordGuildId":"123456789012345678"}"""));
            db.ChangeTracker.Clear();
            await service.UpdateTournamentAsync(tournamentId.ToString(),
                Patch("""{"discordGuildId":null}"""));
            db.ChangeTracker.Clear();
            stored = await db.Tournaments.AsNoTracking()
                .FirstAsync(t => t.Id == tournamentId);
            Assert.Null(stored.DiscordGuildId);
        }
    }

    [DbFact]
    public async Task Create_accepts_a_guild_and_a_patch_without_the_key_leaves_it_alone()
    {
        var (db, tournamentId) = await SeededAsync();
        using (db)
        {
            var service = new TournamentsService(db);
            var ownerId = await db.Tournaments.AsNoTracking()
                .Where(t => t.Id == tournamentId)
                .Select(t => t.OwnerId)
                .FirstAsync();

            var created = await service.CreateTournamentAsync(ownerId, Patch(
                """{"name":"Guild cup two","discordGuildId":"999888777666555444"}"""));
            Assert.Equal("999888777666555444", created.DiscordGuildId);

            // A patch that never mentions the key must not clear it.
            db.ChangeTracker.Clear();
            var row = await service.UpdateTournamentAsync(tournamentId.ToString(),
                Patch("""{"name":"Renamed"}"""));
            Assert.Null(row.DiscordGuildId);

            db.ChangeTracker.Clear();
            await service.UpdateTournamentAsync(created.Id.ToString(),
                Patch("""{"name":"Renamed too"}"""));
            db.ChangeTracker.Clear();
            var stored = await db.Tournaments.AsNoTracking()
                .FirstAsync(t => t.Id == created.Id);
            Assert.Equal("999888777666555444", stored.DiscordGuildId);
        }
    }
}
