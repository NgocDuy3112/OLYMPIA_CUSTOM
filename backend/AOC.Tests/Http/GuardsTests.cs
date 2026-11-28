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
/// must change it". The flag is gone from every guard, and migration 0035 drops the column — no
/// route may answer <c>PASSWORD_CHANGE_REQUIRED</c> any more.
/// </summary>
public class GuardsTests : IDisposable
{
    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> created = [];

    private async Task<UserEntity> CreateUserAsync()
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
        builder.Services.AddSingleton(new PlayerProfileService(db));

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
    public async Task A_guarded_route_answers_normally_without_the_forced_change_flag()
    {
        var player = await CreateUserAsync();
        var app = BuildApp();
        try
        {
            // Before C1 this could answer 409 PASSWORD_CHANGE_REQUIRED and the client bounced to
            // /password. The flag and its column are gone, so the route simply works.
            var http = ContextFor(app, player, """{"displayName":"Không còn bị chặn"}""");
            await EndpointOf(app, "/api/auth/profile").RequestDelegate!(http);

            Assert.Equal(200, http.Response.StatusCode);

            db.ChangeTracker.Clear();
            var stored = await db.Users.AsNoTracking().SingleAsync(u => u.Id == player.Id);
            Assert.Equal("Không còn bị chặn", stored.DisplayName);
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
