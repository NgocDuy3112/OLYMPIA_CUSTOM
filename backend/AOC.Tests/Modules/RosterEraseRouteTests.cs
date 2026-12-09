using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using AOC.Api.Http;
using AOC.Api.Modules.Matches;
using AOC.Api.Modules.Roster;
using AOC.Api.Modules.Standings;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// DELETE /portal/players/{userId} — the desk's erasure. It is not the roster's "Bỏ": that
/// one takes a contestant off a tournament and keeps the record, this one deletes the account
/// and every row that named it.
/// </summary>
public class RosterEraseRouteTests : IDisposable
{
    private const string Pattern = "/portal/players/{userId}";

    private sealed record Seeded(WebApplication App, Guid AdminId, Guid PlayerId);

    private readonly AOCDbContext db = AuthTestDb.OpenDb();

    private async Task<Seeded> SeedAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var now = DateTime.UtcNow;
        var admin = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.ADMIN,
            Username = "erase-admin-" + Guid.NewGuid().ToString("N")[..8],
            DisplayName = "Admin",
            TokenVersion = 2,
            CreatedAt = now,
            UpdatedAt = now
        };
        var player = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = "erase-player-" + Guid.NewGuid().ToString("N")[..8],
            Email = $"erase-{Guid.NewGuid():N}@example.test",
            DisplayName = "An",
            TokenVersion = 1,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.AddRange(admin, player);
        await db.SaveChangesAsync();

        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddScoped<StandingsService>();
        builder.Services.AddScoped<ContestantVoidService>();
        builder.Services.AddScoped<RosterService>();
        builder.Services.AddScoped<AOC.Infrastructure.Audit.AuditService>();

        var app = builder.Build();
        app.MapRosterRoutes();
        return new Seeded(app, admin.Id, player.Id);
    }

    private static RouteEndpoint EndpointOf(WebApplication app)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == Pattern
                && endpoint.Metadata.GetMetadata<HttpMethodMetadata>()!.HttpMethods.Contains("DELETE"));

    private static async Task<(int Status, JsonElement Body)> DeleteAsync(
        Seeded seeded, Guid sessionUserId, Guid targetUserId, string role = "ADMIN")
    {
        var token = new SessionTokens().SignSession(Surface.PORTAL,
            new SessionTokenPayload(sessionUserId.ToString(), role, 2));

        var http = new DefaultHttpContext { RequestServices = seeded.App.Services };
        http.Request.Method = "DELETE";
        http.Request.Path = Pattern.Replace("{userId}", targetUserId.ToString());
        http.Request.RouteValues["userId"] = targetUserId.ToString();
        http.Request.Headers.Cookie = $"{CookieNames.For(Surface.PORTAL)}={token}";
        http.Response.Body = new MemoryStream();

        await EndpointOf(seeded.App).RequestDelegate!(http);

        http.Response.Body.Position = 0;
        using var document = await JsonDocument.ParseAsync(http.Response.Body);
        return (http.Response.StatusCode, document.RootElement.Clone());
    }

    [DbFact]
    public async Task Deleting_a_contestant_answers_with_the_erased_id_and_says_so_in_the_audit()
    {
        var seeded = await SeedAsync();
        try
        {
            var (status, body) = await DeleteAsync(seeded, seeded.AdminId, seeded.PlayerId);

            Assert.Equal(200, status);
            Assert.Equal(seeded.PlayerId, body.GetProperty("deleted").GetGuid());

            db.ChangeTracker.Clear();
            Assert.False(await db.Users.AsNoTracking().AnyAsync(u => u.Id == seeded.PlayerId));

            var erased = await db.AuditEvents.AsNoTracking()
                .Where(e => e.Action == "player_erased")
                .OrderByDescending(e => e.CreatedAt)
                .FirstAsync();
            Assert.Null(erased.TargetId);
            Assert.Equal(seeded.PlayerId.ToString(),
                erased.Details!.Value.GetProperty("playerId").GetString());
            Assert.Equal(seeded.AdminId, erased.ActorId);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task An_operator_cannot_erase_their_own_account()
    {
        var seeded = await SeedAsync();
        try
        {
            var refused = await Assert.ThrowsAsync<ApiException>(
                () => DeleteAsync(seeded, seeded.AdminId, seeded.AdminId));

            Assert.Equal(400, refused.Status);
            Assert.Equal("an account cannot erase itself", refused.Message);
            Assert.True(await db.Users.AsNoTracking().AnyAsync(u => u.Id == seeded.AdminId));
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    public void Dispose() => db.Dispose();
}
