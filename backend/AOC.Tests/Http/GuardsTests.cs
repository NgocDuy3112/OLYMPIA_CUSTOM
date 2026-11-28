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
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// C1 (design-review Q1/P7): the invite model replaced "the desk hands you a password and you
/// must change it". The flag is gone from every guard, so no route may answer
/// <c>PASSWORD_CHANGE_REQUIRED</c> any more — the column survives only until the migration.
/// </summary>
public class GuardsTests : IDisposable
{
    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> created = [];

    private async Task<UserEntity> CreateUserAsync(bool mustChangePassword)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var now = DateTime.UtcNow;
        var user = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = $"guards-{suffix}",
            Email = $"guards-{suffix}@example.com",
            DisplayName = "Guards",
            MustChangePassword = mustChangePassword,
            TokenVersion = 1,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        created.Add(user.Id);
        return user;
    }

    private WebApplication BuildApp()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddSingleton(sp => new AuditService(db, NullLogger<AuditService>.Instance, []));

        var app = builder.Build();
        app.MapPlayerProfileRoutes();
        return app;
    }

    private static RouteEndpoint EndpointOf(WebApplication app, string pattern)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == pattern);

    private static DefaultHttpContext ContextFor(WebApplication app, UserEntity user, string body)
    {
        var http = new DefaultHttpContext { RequestServices = app.Services };
        http.Request.Method = "PATCH";
        http.Request.Path = "/api/auth/profile";
        http.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes(body));
        http.Request.Headers.Cookie = $"{CookieNames.For(Surface.GAMEPLAY)}=" + new SessionTokens()
            .SignSession(Surface.GAMEPLAY,
                new SessionTokenPayload(user.Id.ToString(), user.Role.ToString(), user.TokenVersion));
        http.Response.Body = new MemoryStream();
        return http;
    }

    [DbFact]
    public async Task The_dead_forced_change_flag_no_longer_blocks_a_guarded_route()
    {
        var stale = await CreateUserAsync(mustChangePassword: true);
        var app = BuildApp();
        try
        {
            // Before C1 this answered 409 PASSWORD_CHANGE_REQUIRED and the client bounced to
            // /password. The column still exists, so the row is exactly what an old account
            // looks like — and it must simply work now.
            var http = ContextFor(app, stale, """{"displayName":"Không còn bị chặn"}""");
            await EndpointOf(app, "/api/auth/profile").RequestDelegate!(http);

            Assert.Equal(200, http.Response.StatusCode);

            db.ChangeTracker.Clear();
            var stored = await db.Users.AsNoTracking().SingleAsync(u => u.Id == stale.Id);
            Assert.Equal("Không còn bị chặn", stored.DisplayName);
            Assert.True(stored.MustChangePassword);
        }
        finally
        {
            await app.DisposeAsync();
        }
    }

    public void Dispose()
    {
        if (created.Count == 0) return;
        db.ChangeTracker.Clear();
        db.AuditEvents.RemoveRange(db.AuditEvents.Where(e => e.ActorId != null && created.Contains(e.ActorId.Value)));
        db.Users.RemoveRange(db.Users.Where(u => created.Contains(u.Id)));
        db.SaveChanges();
        db.Dispose();
        GC.SuppressFinalize(this);
    }
}
