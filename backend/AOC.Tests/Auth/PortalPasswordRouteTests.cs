using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Api.Modules.Auth;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// POST /portal/auth/change-password — the portal twin that makes the operator's /password page work.
/// A portal session holds `portal_session` only, so the gameplay route can never serve it (H1).
/// </summary>
public class PortalPasswordRouteTests : IDisposable
{
    private const string Pattern = "/portal/auth/change-password";
    private const string OldPassword = "old-operator-password-1";
    private const string NewPassword = "new-operator-password-2";

    private readonly AOCDbContext db = AuthTestDb.OpenDb();

    private sealed record Seeded(
        WebApplication App, Guid OperatorId, Guid PlayerId, string OperatorUsername, Guid InvitedId);

    private async Task<Seeded> SeedAppAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();

        var now = DateTime.UtcNow;
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var op = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.OPERATOR,
            Username = $"portal-op-{suffix}",
            DisplayName = "Portal Operator",
            PasswordHash = await PasswordHasher.HashAsync(OldPassword),
            TokenVersion = 1,
            CreatedAt = now,
            UpdatedAt = now
        };
        var player = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = $"portal-player-{suffix}",
            DisplayName = "Portal Player",
            PasswordHash = await PasswordHasher.HashAsync(OldPassword),
            TokenVersion = 1,
            CreatedAt = now,
            UpdatedAt = now
        };
        var inviteOnly = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.OPERATOR,
            Username = $"portal-invited-{suffix}",
            DisplayName = "Invited Operator",
            PasswordHash = null,
            TokenVersion = 1,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.AddRange(op, player, inviteOnly);
        await db.SaveChangesAsync();

        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddSingleton(sp => new AuditService(
            db, NullLogger<AuditService>.Instance, []));
        builder.Services.AddSingleton(new PortalAccountService(db));

        var app = builder.Build();
        app.MapAuthRoutes();
        return new Seeded(app, op.Id, player.Id, op.Username, inviteOnly.Id);
    }

    private static RouteEndpoint EndpointOf(WebApplication app, string pattern)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == pattern
                && endpoint.Metadata.GetMetadata<HttpMethodMetadata>()!.HttpMethods.Contains("POST"));

    private static string SessionFor(Surface surface, Guid userId, string role, int tokenVersion)
        => new SessionTokens().SignSession(surface, new SessionTokenPayload(
            userId.ToString(), role, tokenVersion));

    private static DefaultHttpContext ContextFor(WebApplication app, string? cookie, object? body = null)
    {
        var http = new DefaultHttpContext { RequestServices = app.Services };
        http.Request.Method = "POST";
        http.Request.Path = Pattern;
        if (cookie is not null) http.Request.Headers.Cookie = cookie;
        var json = JsonSerializer.Serialize(body ?? new { currentPassword = OldPassword, newPassword = NewPassword });
        http.Request.Body = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(json));
        http.Request.ContentType = "application/json";
        http.Response.Body = new MemoryStream();
        return http;
    }

    private static string PortalCookie(Guid userId, string role, int tokenVersion = 1)
        => $"{CookieNames.For(Surface.PORTAL)}={SessionFor(Surface.PORTAL, userId, role, tokenVersion)}";

    private static async Task<ApiException> RefusalAsync(DefaultHttpContext http, WebApplication app)
        => await Assert.ThrowsAsync<ApiException>(
            () => EndpointOf(app, Pattern).RequestDelegate!(http));

    private static async Task<JsonElement> SendOkAsync(DefaultHttpContext http, WebApplication app)
    {
        await EndpointOf(app, Pattern).RequestDelegate!(http);
        http.Response.Body.Position = 0;
        using var document = await JsonDocument.ParseAsync(http.Response.Body);
        return document.RootElement.Clone();
    }

    [DbFact]
    public async Task The_route_needs_a_portal_session()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var error = await RefusalAsync(ContextFor(seeded.App, cookie: null), seeded.App);
            Assert.Equal(401, error.Status);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task A_gameplay_session_cannot_change_the_password_here()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var gameplay = $"{CookieNames.For(Surface.GAMEPLAY)}=" +
                SessionFor(Surface.GAMEPLAY, seeded.OperatorId, "OPERATOR", 1);

            var error = await RefusalAsync(ContextFor(seeded.App, gameplay), seeded.App);

            Assert.Equal(401, error.Status);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task A_player_portal_session_is_refused()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var error = await RefusalAsync(
                ContextFor(seeded.App, PortalCookie(seeded.PlayerId, "PLAYER")), seeded.App);

            Assert.Equal(403, error.Status);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task The_current_password_is_required_and_verified()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var cookie = PortalCookie(seeded.OperatorId, "OPERATOR");

            var missing = await RefusalAsync(
                ContextFor(seeded.App, cookie, new { newPassword = NewPassword }), seeded.App);
            Assert.Equal(400, missing.Status);

            var wrong = await RefusalAsync(
                ContextFor(seeded.App, cookie, new { currentPassword = "not-it-at-all", newPassword = NewPassword }),
                seeded.App);
            Assert.Equal(401, wrong.Status);

            var same = await RefusalAsync(
                ContextFor(seeded.App, cookie, new { currentPassword = OldPassword, newPassword = OldPassword }),
                seeded.App);
            Assert.Equal(400, same.Status);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task The_operator_password_floor_is_twelve()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var eleven = new string('a', 11);
            var error = await RefusalAsync(
                ContextFor(seeded.App, PortalCookie(seeded.OperatorId, "OPERATOR"),
                    new { currentPassword = OldPassword, newPassword = eleven }),
                seeded.App);

            Assert.Equal(400, error.Status);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Success_rotates_the_hash_bumps_the_version_and_keeps_the_changer_signed_in()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var http = ContextFor(seeded.App, PortalCookie(seeded.OperatorId, "OPERATOR"));

            var body = await SendOkAsync(http, seeded.App);

            Assert.True(body.GetProperty("ok").GetBoolean());
            Assert.Equal("Portal Operator", body.GetProperty("displayName").GetString());

            db.ChangeTracker.Clear();
            var tracked = await db.Users.AsNoTracking().FirstAsync(u => u.Id == seeded.OperatorId);
            Assert.Equal(2, tracked.TokenVersion);
            Assert.True(await PasswordHasher.VerifyAsync(tracked.PasswordHash!, NewPassword));
            Assert.False(await PasswordHasher.VerifyAsync(tracked.PasswordHash!, OldPassword));

            // The route re-signs the PORTAL cookie (not the gameplay one) with the new version.
            var setCookie = http.Response.Headers.SetCookie.ToString();
            Assert.Contains(CookieNames.For(Surface.PORTAL) + "=", setCookie);
            Assert.DoesNotContain(CookieNames.For(Surface.GAMEPLAY) + "=", setCookie);

            // The old portal cookie is dead: the guard compares TokenVersion.
            var me = new DefaultHttpContext { RequestServices = seeded.App.Services };
            me.Request.Method = "GET";
            me.Request.Path = "/portal/auth/me";
            me.Request.Headers.Cookie = PortalCookie(seeded.OperatorId, "OPERATOR", tokenVersion: 1);
            me.Response.Body = new MemoryStream();
            var meEndpoint = ((IEndpointRouteBuilder)seeded.App).DataSources
                .SelectMany(source => source.Endpoints)
                .OfType<RouteEndpoint>()
                .Single(endpoint => endpoint.RoutePattern.RawText == "/portal/auth/me");
            var revoked = await Assert.ThrowsAsync<ApiException>(
                () => meEndpoint.RequestDelegate!(me));
            Assert.Equal(401, revoked.Status);

            // ... while the freshly signed one still works.
            var fresh = new DefaultHttpContext { RequestServices = seeded.App.Services };
            fresh.Request.Method = "GET";
            fresh.Request.Path = "/portal/auth/me";
            fresh.Request.Headers.Cookie = PortalCookie(seeded.OperatorId, "OPERATOR", tokenVersion: 2);
            fresh.Response.Body = new MemoryStream();
            await meEndpoint.RequestDelegate!(fresh);
            fresh.Response.Body.Position = 0;
            using var document = await JsonDocument.ParseAsync(fresh.Response.Body);
            var meBody = document.RootElement.Clone();
            Assert.True(meBody.GetProperty("hasPassword").GetBoolean());
            Assert.Equal("OPERATOR", meBody.GetProperty("role").GetString());
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task The_route_audits_the_change()
    {
        var seeded = await SeedAppAsync();
        try
        {
            await SendOkAsync(
                ContextFor(seeded.App, PortalCookie(seeded.OperatorId, "OPERATOR")), seeded.App);

            db.ChangeTracker.Clear();
            var row = await db.AuditEvents.AsNoTracking()
                .SingleAsync(e => e.Action == "password_changed" && e.ActorId == seeded.OperatorId);

            Assert.Equal(seeded.OperatorId, row.ActorId);
            Assert.Equal(seeded.OperatorId, row.TargetId);
            Assert.Equal("portal", row.Details!.Value.GetProperty("surface").GetString());
            Assert.Equal(seeded.OperatorUsername, row.Details!.Value.GetProperty("username").GetString());
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task An_invited_operator_may_set_a_password_without_the_current_one()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var http = ContextFor(seeded.App, PortalCookie(seeded.InvitedId, "OPERATOR"),
                new { newPassword = NewPassword });

            await SendOkAsync(http, seeded.App);

            db.ChangeTracker.Clear();
            var tracked = await db.Users.AsNoTracking().FirstAsync(u => u.Id == seeded.InvitedId);
            Assert.True(await PasswordHasher.VerifyAsync(tracked.PasswordHash!, NewPassword));
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    public void Dispose() => db.Dispose();
}
