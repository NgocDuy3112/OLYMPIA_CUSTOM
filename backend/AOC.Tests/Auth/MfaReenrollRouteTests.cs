using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using OtpNet;
using AOC.Api.Http;
using AOC.Api.Modules.Auth;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// D2 — replace the authenticator. A lost phone must not lose the account, so the operator
/// proves the password, gets a fresh secret, and confirms it through the SAME
/// <c>POST /portal/auth/mfa</c> that first-time enrollment uses (that path already sets
/// <c>TotpEnabledAt</c> on the first good code).
/// </summary>
public class MfaReenrollRouteTests : IDisposable
{
    private const string Reenroll = "/portal/auth/mfa/reenroll";
    private const string Confirm = "/portal/auth/mfa";
    private const string Me = "/portal/auth/me";
    private const string Password = "operator-password-1";

    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    /// <summary>Only what this class created: `MfaMessageTests` owns `mfa-…` usernames too,
    /// so a prefix-wide cleanup would delete another test's fixture mid-run.</summary>
    private readonly List<Guid> created = [];

    private sealed record Seeded(WebApplication App, Guid OperatorId, Guid PlayerId, string Username);

    private async Task<Seeded> SeedAppAsync(bool withPassword = true)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var now = DateTime.UtcNow;
        var op = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.OPERATOR,
            Username = $"mfa-op-{suffix}",
            DisplayName = "MFA Operator",
            PasswordHash = withPassword ? await PasswordHasher.HashAsync(Password) : null,
            TotpSecret = TotpService.NewTotpSecret(),
            TotpEnabledAt = now,
            TokenVersion = 2,
            CreatedAt = now,
            UpdatedAt = now
        };
        var player = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = $"mfa-player-{suffix}",
            DisplayName = "MFA Player",
            PasswordHash = await PasswordHasher.HashAsync(Password),
            TokenVersion = 1,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.AddRange(op, player);
        await db.SaveChangesAsync();
        created.Add(op.Id);
        created.Add(player.Id);

        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddSingleton(sp => new AuditService(db, NullLogger<AuditService>.Instance, []));
        builder.Services.AddSingleton(new PortalAccountService(db));
        builder.Services.AddSingleton(sp => new AuthService(
            db, sp.GetRequiredService<SessionTokens>(), sp.GetRequiredService<AuditService>()));

        var app = builder.Build();
        app.MapAuthRoutes();
        return new Seeded(app, op.Id, player.Id, op.Username);
    }

    private static RouteEndpoint EndpointOf(WebApplication app, string pattern)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == pattern);

    private static string PortalCookie(Guid userId, string role, int tokenVersion)
        => $"{CookieNames.For(Surface.PORTAL)}=" + new SessionTokens().SignSession(Surface.PORTAL,
            new SessionTokenPayload(userId.ToString(), role, tokenVersion));

    private static DefaultHttpContext ContextFor(
        WebApplication app, string pattern, string? cookie, object? body = null)
    {
        var http = new DefaultHttpContext { RequestServices = app.Services };
        http.Request.Method = "POST";
        http.Request.Path = pattern;
        if (cookie is not null) http.Request.Headers.Cookie = cookie;
        var json = JsonSerializer.Serialize(body ?? new { });
        http.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes(json));
        http.Request.ContentType = "application/json";
        http.Response.Body = new MemoryStream();
        return http;
    }

    private static async Task<JsonElement> SendOkAsync(DefaultHttpContext http, WebApplication app)
    {
        await EndpointOf(app, http.Request.Path.Value!).RequestDelegate!(http);
        http.Response.Body.Position = 0;
        using var document = await JsonDocument.ParseAsync(http.Response.Body);
        return document.RootElement.Clone();
    }

    private static Task<ApiException> RefusalAsync(DefaultHttpContext http, WebApplication app)
        => Assert.ThrowsAsync<ApiException>(
            () => EndpointOf(app, http.Request.Path.Value!).RequestDelegate!(http));

    private static string CodeFor(string secret) => new Totp(Base32Encoding.ToBytes(secret)).ComputeTotp();

    private async Task<UserEntity> ReloadAsync(Guid userId)
    {
        db.ChangeTracker.Clear();
        return await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
    }

    [DbFact]
    public async Task The_route_needs_a_portal_session()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var anonymous = await RefusalAsync(
                ContextFor(seeded.App, Reenroll, null, new { currentPassword = Password }), seeded.App);
            Assert.Equal(401, anonymous.Status);

            // A gameplay cookie lives on another surface and must not open a portal route.
            var gameplayCookie = $"{CookieNames.For(Surface.GAMEPLAY)}=" + new SessionTokens()
                .SignSession(Surface.GAMEPLAY,
                    new SessionTokenPayload(seeded.OperatorId.ToString(), "OPERATOR", 2));
            var crossSurface = await RefusalAsync(
                ContextFor(seeded.App, Reenroll, gameplayCookie, new { currentPassword = Password }),
                seeded.App);
            Assert.Equal(401, crossSurface.Status);

            var player = await RefusalAsync(ContextFor(seeded.App, Reenroll,
                PortalCookie(seeded.PlayerId, "PLAYER", 1), new { currentPassword = Password }), seeded.App);
            Assert.Equal(403, player.Status);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task A_wrong_or_missing_password_rotates_nothing()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var before = await ReloadAsync(seeded.OperatorId);
            var cookie = PortalCookie(seeded.OperatorId, "OPERATOR", 2);

            var wrong = await RefusalAsync(
                ContextFor(seeded.App, Reenroll, cookie, new { currentPassword = "not-the-password" }),
                seeded.App);
            Assert.Equal(401, wrong.Status);
            Assert.Equal("Mật khẩu hiện tại không đúng.", wrong.Message);

            var missing = await RefusalAsync(
                ContextFor(seeded.App, Reenroll, cookie, new { currentPassword = "" }), seeded.App);
            Assert.Equal(400, missing.Status);

            var after = await ReloadAsync(seeded.OperatorId);
            Assert.Equal(before.TotpSecret, after.TotpSecret);
            Assert.NotNull(after.TotpEnabledAt);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Re_enroll_rotates_the_secret_and_leaves_mfa_pending()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var before = await ReloadAsync(seeded.OperatorId);

            var body = await SendOkAsync(
                ContextFor(seeded.App, Reenroll, PortalCookie(seeded.OperatorId, "OPERATOR", 2),
                    new { currentPassword = Password }),
                seeded.App);

            var pendingToken = body.GetProperty("pendingToken").GetString();
            var otpauthUri = body.GetProperty("otpauthUri").GetString();
            Assert.False(string.IsNullOrEmpty(pendingToken));
            Assert.False(string.IsNullOrEmpty(otpauthUri));

            var after = await ReloadAsync(seeded.OperatorId);
            Assert.NotEqual(before.TotpSecret, after.TotpSecret);
            Assert.Contains(after.TotpSecret!, otpauthUri);
            Assert.Null(after.TotpEnabledAt);
            Assert.Null(after.TotpLastUsedStep);
            // The live session survives: bumping the version here would sign the operator out
            // mid-flow, before the new device is confirmed.
            Assert.Equal(before.TokenVersion, after.TokenVersion);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task The_old_device_is_refused_and_the_new_one_confirms()
    {
        var seeded = await SeedAppAsync();
        try
        {
            var before = await ReloadAsync(seeded.OperatorId);
            var oldCode = CodeFor(before.TotpSecret!);
            var cookie = PortalCookie(seeded.OperatorId, "OPERATOR", 2);

            var body = await SendOkAsync(
                ContextFor(seeded.App, Reenroll, cookie, new { currentPassword = Password }), seeded.App);
            var pendingToken = body.GetProperty("pendingToken").GetString()!;
            var newSecret = (await ReloadAsync(seeded.OperatorId)).TotpSecret!;

            var oldDevice = await RefusalAsync(
                ContextFor(seeded.App, Confirm, null, new { pendingToken, code = oldCode }), seeded.App);
            Assert.Equal(401, oldDevice.Status);

            var confirmation = ContextFor(seeded.App, Confirm, null,
                new { pendingToken, code = CodeFor(newSecret) });
            var ok = await SendOkAsync(confirmation, seeded.App);
            Assert.True(ok.GetProperty("ok").GetBoolean());

            var after = await ReloadAsync(seeded.OperatorId);
            Assert.NotNull(after.TotpEnabledAt);

            // `me` reads the flag the Account page shows: back to true after the confirm.
            var me = new DefaultHttpContext { RequestServices = seeded.App.Services };
            me.Request.Method = "GET";
            me.Request.Path = Me;
            me.Request.Headers.Cookie = cookie;
            me.Response.Body = new MemoryStream();
            await EndpointOf(seeded.App, Me).RequestDelegate!(me);
            me.Response.Body.Position = 0;
            using var document = await JsonDocument.ParseAsync(me.Response.Body);
            Assert.True(document.RootElement.GetProperty("totpEnabled").GetBoolean());
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task The_route_audits_the_re_enroll()
    {
        var seeded = await SeedAppAsync();
        try
        {
            await SendOkAsync(ContextFor(seeded.App, Reenroll,
                PortalCookie(seeded.OperatorId, "OPERATOR", 2), new { currentPassword = Password }),
                seeded.App);

            db.ChangeTracker.Clear();
            var wrote = await db.AuditEvents.AsNoTracking()
                .SingleAsync(e => e.TargetId == seeded.OperatorId && e.Action == "mfa_reenrolled");
            Assert.Equal(seeded.OperatorId, wrote.ActorId);
            Assert.Equal(seeded.OperatorId, wrote.Details!.Value.GetProperty("userId").GetGuid());
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task An_operator_without_a_password_is_sent_to_the_invite()
    {
        var seeded = await SeedAppAsync(withPassword: false);
        try
        {
            var rejected = await RefusalAsync(ContextFor(seeded.App, Reenroll,
                PortalCookie(seeded.OperatorId, "OPERATOR", 2), new { currentPassword = Password }),
                seeded.App);

            Assert.Equal(400, rejected.Status);
            Assert.Contains("link mời", rejected.Message);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    public void Dispose()
    {
        if (created.Count == 0) return;
        db.ChangeTracker.Clear();
        db.AuditEvents.RemoveRange(db.AuditEvents.Where(e => e.ActorId != null
            && created.Contains(e.ActorId.Value)));
        db.Users.RemoveRange(db.Users.Where(u => created.Contains(u.Id)));
        db.SaveChanges();
        db.Dispose();
        GC.SuppressFinalize(this);
    }
}
