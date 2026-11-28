using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using AOC.Api.Http;
using AOC.Api.Modules.Auth;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// PATCH /api/auth/profile — the self-service half of the profile (the Players desk keeps
/// PATCH /portal/players/{userId}). The route is deliberately not under /api/auth/me, so the
/// "set your password first" gate applies to it.
/// </summary>
public class PlayerProfileRouteTests : IDisposable
{
    private const string Pattern = "/api/auth/profile";

    private sealed record Seeded(WebApplication App, UserEntity Player);

    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> created = [];

    private async Task<UserEntity> CreatePlayerAsync(string? discordId = null)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var now = DateTime.UtcNow;
        var user = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = $"profile-{suffix}",
            Email = $"profile-{suffix}@example.com",
            DisplayName = $"Profile {suffix}",
            DiscordId = discordId,
            TokenVersion = 3,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        created.Add(user.Id);
        return user;
    }

    private async Task<Seeded> SeedAsync()
        => new(BuildApp(), await CreatePlayerAsync());

    private static RouteEndpoint EndpointOf(WebApplication app)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == Pattern);

    private static DefaultHttpContext ContextFor(Seeded seeded, string body, bool signedIn = true,
        int? tokenVersion = null)
    {
        var http = new DefaultHttpContext { RequestServices = seeded.App.Services };
        http.Request.Method = "PATCH";
        http.Request.Path = Pattern;
        http.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes(body));
        http.Response.Body = new MemoryStream();
        if (signedIn)
        {
            var token = new SessionTokens().SignSession(Surface.GAMEPLAY,
                new SessionTokenPayload(seeded.Player.Id.ToString(), "PLAYER",
                    tokenVersion ?? seeded.Player.TokenVersion));
            http.Request.Headers.Cookie = $"{CookieNames.For(Surface.GAMEPLAY)}={token}";
        }
        return http;
    }

    private static async Task<(int Status, JsonElement Body)> SendAsync(
        Seeded seeded, string body, bool signedIn = true, int? tokenVersion = null)
    {
        var http = ContextFor(seeded, body, signedIn, tokenVersion);
        await EndpointOf(seeded.App).RequestDelegate!(http);
        http.Response.Body.Position = 0;
        using var document = await JsonDocument.ParseAsync(http.Response.Body);
        return (http.Response.StatusCode, document.RootElement.Clone());
    }

    private async Task<UserEntity> ReloadAsync(Guid userId)
    {
        db.ChangeTracker.Clear();
        return await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
    }

    [DbFact]
    public async Task Patch_edits_display_name_and_discord_id_in_one_call()
    {
        var seeded = await SeedAsync();
        try
        {
            var (status, body) = await SendAsync(seeded,
                """{"displayName":"  Ngọc Duy  ","discordId":"123456789012345678"}""");

            Assert.Equal(200, status);
            Assert.Equal(seeded.Player.Id, body.GetProperty("userId").GetGuid());
            Assert.Equal("Ngọc Duy", body.GetProperty("displayName").GetString());
            Assert.Equal("123456789012345678", body.GetProperty("discordId").GetString());

            var stored = await ReloadAsync(seeded.Player.Id);
            Assert.Equal("Ngọc Duy", stored.DisplayName);
            Assert.Equal("123456789012345678", stored.DiscordId);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_writes_one_player_updated_audit_event_tagged_self()
    {
        var seeded = await SeedAsync();
        try
        {
            await SendAsync(seeded, """{"displayName":"Audited"}""");

            db.ChangeTracker.Clear();
            var events = await db.AuditEvents.AsNoTracking()
                .Where(e => e.TargetId == seeded.Player.Id && e.Action == "player_updated")
                .ToListAsync();

            var wrote = Assert.Single(events);
            Assert.Equal(seeded.Player.Id, wrote.ActorId);
            var details = wrote.Details!.Value;
            Assert.Equal("self", details.GetProperty("source").GetString());
            Assert.Equal(["displayName"], details.GetProperty("fields").EnumerateArray()
                .Select(field => field.GetString()).ToArray());
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_keeps_the_session_and_the_token_version()
    {
        var seeded = await SeedAsync();
        try
        {
            await SendAsync(seeded, """{"displayName":"Lần một"}""");
            var (status, body) = await SendAsync(seeded, """{"displayName":"Lần hai"}""");

            Assert.Equal(200, status);
            Assert.Equal("Lần hai", body.GetProperty("displayName").GetString());
            var stored = await ReloadAsync(seeded.Player.Id);
            Assert.Equal(3, stored.TokenVersion);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_clears_the_discord_id_with_an_empty_string()
    {
        var player = await CreatePlayerAsync(discordId: "999888777666555");
        var seeded = new Seeded(BuildApp(), player);
        try
        {
            var (status, body) = await SendAsync(seeded, """{"discordId":""}""");

            Assert.Equal(200, status);
            Assert.Equal(JsonValueKind.Null, body.GetProperty("discordId").ValueKind);
            Assert.Null((await ReloadAsync(player.Id)).DiscordId);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_refuses_a_discord_id_another_player_already_holds()
    {
        var other = await CreatePlayerAsync(discordId: "111222333444555");
        var player = await CreatePlayerAsync(discordId: "666777888999000");
        var seeded = new Seeded(BuildApp(), player);
        try
        {
            var rejected = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, """{"discordId":"111222333444555"}"""));

            Assert.Equal(409, rejected.Status);
            Assert.Equal("Discord ID này đã thuộc về người khác.", rejected.Message);
            Assert.Equal("666777888999000", (await ReloadAsync(player.Id)).DiscordId);
            Assert.Equal("111222333444555", (await ReloadAsync(other.Id)).DiscordId);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_rejects_a_malformed_discord_id()
    {
        var seeded = await SeedAsync();
        try
        {
            var rejected = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, """{"discordId":"duy#1234"}"""));

            Assert.Equal(400, rejected.Status);
            Assert.Equal("/discordId: String does not match pattern", rejected.Message);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_rejects_an_empty_or_too_long_display_name()
    {
        var seeded = await SeedAsync();
        try
        {
            var empty = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, """{"displayName":"   "}"""));
            Assert.Equal(400, empty.Status);
            Assert.Equal("/displayName: String must have at least 1 characters", empty.Message);

            var tooLong = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, JsonSerializer.Serialize(new { displayName = new string('a', 101) })));
            Assert.Equal(400, tooLong.Status);
            Assert.Equal("/displayName: String must have at most 100 characters", tooLong.Message);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_rejects_an_empty_body_and_an_unpatchable_field()
    {
        var seeded = await SeedAsync();
        try
        {
            var empty = await Assert.ThrowsAsync<ApiException>(() => SendAsync(seeded, "{}"));
            Assert.Equal(400, empty.Status);
            Assert.Equal("body must have at least 1 properties", empty.Message);

            // email is the login identifier and Google's account key — never self-service.
            var email = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, """{"email":"someone-else@example.com"}"""));
            Assert.Equal(400, email.Status);
            Assert.Equal(seeded.Player.Email, (await ReloadAsync(seeded.Player.Id)).Email);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_is_not_exempt_from_the_set_password_gate()
    {
        // Guards.PasswordChangeExempt matches /api/auth/me by segment prefix, which is why the
        // write does not live under it: the profile route must answer 409 until a first
        // password is set, exactly like every other service call.
        var player = await CreatePlayerAsync();
        player.MustChangePassword = true;
        await db.SaveChangesAsync();
        var seeded = new Seeded(BuildApp(), player);
        try
        {
            var rejected = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, """{"displayName":"Too early"}"""));

            Assert.Equal(409, rejected.Status);
            Assert.Equal("PASSWORD_CHANGE_REQUIRED", rejected.Error);
            Assert.Equal(player.DisplayName, (await ReloadAsync(player.Id)).DisplayName);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Patch_requires_a_gameplay_session()
    {
        var seeded = await SeedAsync();
        try
        {
            var anonymous = await Assert.ThrowsAsync<ApiException>(() => SendAsync(seeded, "{}", signedIn: false));
            Assert.Equal(401, anonymous.Status);

            var revoked = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, """{"displayName":"Revoked"}""", tokenVersion: seeded.Player.TokenVersion + 1));
            Assert.Equal(401, revoked.Status);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    private WebApplication BuildApp()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddScoped<AOC.Infrastructure.Audit.AuditService>();

        var app = builder.Build();
        app.MapPlayerProfileRoutes();
        return app;
    }

    public void Dispose()
    {
        if (created.Count > 0)
        {
            db.ChangeTracker.Clear();
            db.AuditEvents.RemoveRange(db.AuditEvents.Where(e => e.ActorId != null
                && created.Contains(e.ActorId.Value)));
            db.Users.RemoveRange(db.Users.Where(u => created.Contains(u.Id)));
            db.SaveChanges();
        }
        db.Dispose();
        GC.SuppressFinalize(this);
    }
}
