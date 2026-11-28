using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Api.Modules.Auth;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// G2 (design-review): the two auth failures worth a ledger row now write one —
/// <c>auth_login_failed</c> (both surfaces) and <c>auth_mfa_failed</c>. The actor is deliberately
/// null (nobody is authenticated yet); the target is the account if it can be resolved, and an
/// unknown username writes nothing at all.
/// </summary>
public class AuthEventAuditTests : IDisposable
{
    private static readonly SessionTokens Tokens = new();

    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> created = [];

    private sealed record Seeded(WebApplication App, UserEntity User, string Password);

    private static AuditService AuditFor(AOCDbContext db)
        => new(db, NullLogger<AuditService>.Instance, []);

    private async Task<(UserEntity User, string Password)> CreateUserAsync(bool totpEnabled = false)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..12];
        var password = $"pw-{suffix}-long-enough";
        var user = new UserEntity
        {
            Role = UserRole.PLAYER,
            Username = $"audit-login-{suffix}",
            Email = $"audit-login-{suffix}@example.com",
            DisplayName = $"Audit {suffix}",
            PasswordHash = await PasswordHasher.HashAsync(password),
            TokenVersion = 1,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        if (totpEnabled)
        {
            user.TotpSecret = TotpService.NewTotpSecret();
            user.TotpEnabledAt = DateTime.UtcNow;
        }
        db.Users.Add(user);
        await db.SaveChangesAsync();
        created.Add(user.Id);
        return (user, password);
    }

    private WebApplication BuildApp()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(Tokens);
        builder.Services.AddSingleton(AuditFor(db));
        builder.Services.AddScoped(sp => new AuthService(
            db, sp.GetRequiredService<SessionTokens>(), sp.GetRequiredService<AuditService>()));

        var app = builder.Build();
        app.MapPlayerAccountRoutes();
        app.MapAuthRoutes();
        return app;
    }

    private static RouteEndpoint EndpointOf(WebApplication app, string pattern)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == pattern);

    private static DefaultHttpContext ContextFor(WebApplication app, string pattern, object body)
    {
        var http = new DefaultHttpContext { RequestServices = app.Services };
        http.Request.Method = "POST";
        http.Request.Path = pattern;
        http.Request.ContentType = "application/json";
        http.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(body)));
        http.Response.Body = new MemoryStream();
        return http;
    }

    private async Task<ApiException> RefusalAsync(WebApplication app, string pattern, object body)
    {
        var http = ContextFor(app, pattern, body);
        return await Assert.ThrowsAsync<ApiException>(
            () => EndpointOf(app, pattern).RequestDelegate!(http));
    }

    private List<AuditEventEntity> EventsOf(Guid targetId, string action)
    {
        db.ChangeTracker.Clear();
        return db.AuditEvents.AsNoTracking()
            .Where(e => e.TargetId == targetId && e.Action == action)
            .ToListAsync().GetAwaiter().GetResult();
    }

    [DbFact]
    public async Task A_wrong_portal_password_writes_auth_login_failed_with_no_actor()
    {
        var (user, _) = await CreateUserAsync();
        using var app = BuildApp();

        var error = await RefusalAsync(app, "/portal/auth/login",
            new { username = user.Username, password = "definitely-wrong" });

        Assert.Equal(401, error.Status);
        var row = Assert.Single(EventsOf(user.Id, "auth_login_failed"));
        Assert.Null(row.ActorId);
        Assert.Equal("PORTAL", row.Details!.Value.GetProperty("surface").GetString());
        Assert.Equal(user.Username, row.Details.Value.GetProperty("username").GetString());
    }

    [DbFact]
    public async Task A_wrong_gameplay_password_writes_auth_login_failed_with_no_actor()
    {
        var (user, _) = await CreateUserAsync();
        using var app = BuildApp();

        var error = await RefusalAsync(app, "/api/auth/login",
            new { email = user.Email, password = "definitely-wrong" });

        Assert.Equal(401, error.Status);
        var row = Assert.Single(EventsOf(user.Id, "auth_login_failed"));
        Assert.Null(row.ActorId);
        Assert.Equal("GAMEPLAY", row.Details!.Value.GetProperty("surface").GetString());
    }

    [DbFact]
    public async Task An_unknown_username_writes_nothing()
    {
        using var app = BuildApp();
        var ghost = $"ghost-{Guid.NewGuid():N}";

        var error = await RefusalAsync(app, "/portal/auth/login",
            new { username = ghost, password = "whatever-it-is" });

        Assert.Equal(401, error.Status);
        db.ChangeTracker.Clear();
        var rows = db.AuditEvents.AsNoTracking()
            .Where(e => e.Action == "auth_login_failed")
            .ToListAsync().GetAwaiter().GetResult();
        Assert.DoesNotContain(rows, row =>
            row.Details != null && row.Details.Value.TryGetProperty("username", out var name)
            && name.GetString() == ghost);
    }

    [DbFact]
    public async Task A_wrong_mfa_code_writes_auth_mfa_failed_with_the_reason()
    {
        var (user, password) = await CreateUserAsync(totpEnabled: true);
        using var app = BuildApp();

        var auth = new AuthService(db, Tokens, AuditFor(db));
        var pending = (await auth.StartLoginAsync(Surface.PORTAL, new DefaultHttpContext(),
            user.Username, password)).PendingToken;

        var error = await RefusalAsync(app, "/portal/auth/mfa",
            new { pendingToken = pending, code = "000000" });

        Assert.Equal(401, error.Status);
        var row = Assert.Single(EventsOf(user.Id, "auth_mfa_failed"));
        Assert.Null(row.ActorId);
        Assert.Equal("PORTAL", row.Details!.Value.GetProperty("surface").GetString());
        Assert.False(string.IsNullOrEmpty(row.Details.Value.GetProperty("reason").GetString()));
    }

    public void Dispose()
    {
        if (created.Count == 0) return;
        db.ChangeTracker.Clear();
        db.AuditEvents.RemoveRange(db.AuditEvents.Where(e => e.TargetId != null
            && created.Contains(e.TargetId.Value)));
        db.Users.RemoveRange(db.Users.Where(u => created.Contains(u.Id)));
        db.SaveChanges();
        db.Dispose();
        GC.SuppressFinalize(this);
    }
}
