using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using AOC.Api.Modules.Auth;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// BACKLOG #26 — migration 0035 made <c>matches.scheduled_at</c> nullable, but <c>/api/me/match</c>
/// still read the column with <c>GetDateTime</c>, which throws on SQL NULL. A match with no clock
/// yet is a normal row, so the endpoint has to answer <c>scheduledAt: null</c> instead of 500.
/// </summary>
public class MyMatchScheduleTests : IDisposable
{
    private const string MeMatchPattern = "/api/me/match";

    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> createdUsers = [];
    private readonly List<Guid> createdTournaments = [];
    private readonly List<Guid> createdMatches = [];

    private async Task<Guid> CreatePlayerAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var now = DateTime.UtcNow;
        var user = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = $"my-match-{suffix}",
            DisplayName = "My match",
            TokenVersion = 1,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        createdUsers.Add(user.Id);
        return user.Id;
    }

    private async Task<Guid> CreateMatchAsync(Guid playerId, DateTime? scheduledAt)
    {
        var now = DateTime.UtcNow;
        var tournament = new TournamentEntity
        {
            Id = Guid.NewGuid(),
            Name = "My match cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PUBLIC,
            OwnerId = playerId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new { }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Tournaments.Add(tournament);
        createdTournaments.Add(tournament.Id);
        await db.SaveChangesAsync();

        var match = new MatchEntity
        {
            Id = Guid.NewGuid(),
            TournamentId = tournament.Id,
            StageId = "s1",
            ScheduledAt = scheduledAt,
            Label = "Vòng 1",
            Status = MatchStatus.UPCOMING,
            Players = JsonDefaults.Serialize(new[]
            {
                new Seat { Kind = "user", UserId = playerId.ToString(), Seed = 1 }
            }),
            RoundConfigs = JsonDefaults.EmptyObject,
            Questions = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Matches.Add(match);
        createdMatches.Add(match.Id);
        await db.SaveChangesAsync();
        return match.Id;
    }

    private WebApplication BuildApp()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());

        var app = builder.Build();
        app.MapPlayerAccountRoutes();
        return app;
    }

    private static RouteEndpoint EndpointOf(WebApplication app, string pattern)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == pattern);

    private static DefaultHttpContext ContextFor(WebApplication app, Guid playerId)
    {
        var token = new SessionTokens().SignSession(Surface.GAMEPLAY,
            new SessionTokenPayload(playerId.ToString(), UserRole.PLAYER.ToString(), 1));

        var http = new DefaultHttpContext { RequestServices = app.Services };
        http.Request.Method = "GET";
        http.Request.Path = MeMatchPattern;
        http.Request.Headers.Cookie = $"{CookieNames.For(Surface.GAMEPLAY)}={token}";
        http.Response.Body = new MemoryStream();
        return http;
    }

    private static async Task<JsonElement> BodyAsync(HttpContext http)
    {
        http.Response.Body.Position = 0;
        using var reader = new StreamReader(http.Response.Body, Encoding.UTF8);
        return JsonDocument.Parse(await reader.ReadToEndAsync()).RootElement.Clone();
    }

    [DbFact]
    public async Task A_match_with_no_clock_reports_scheduledAt_null()
    {
        var playerId = await CreatePlayerAsync();
        var matchId = await CreateMatchAsync(playerId, scheduledAt: null);

        await using var app = BuildApp();
        var http = ContextFor(app, playerId);
        await EndpointOf(app, MeMatchPattern).RequestDelegate!(http);

        Assert.Equal(200, http.Response.StatusCode);
        var item = (await BodyAsync(http)).GetProperty("items").EnumerateArray().Single();
        Assert.Equal(matchId, item.GetProperty("matchId").GetGuid());
        Assert.Equal(JsonValueKind.Null, item.GetProperty("scheduledAt").ValueKind);
    }

    [DbFact]
    public async Task A_scheduled_match_still_reports_its_time()
    {
        var playerId = await CreatePlayerAsync();
        var when = new DateTime(2026, 12, 1, 12, 30, 0, DateTimeKind.Utc);
        await CreateMatchAsync(playerId, when);

        await using var app = BuildApp();
        var http = ContextFor(app, playerId);
        await EndpointOf(app, MeMatchPattern).RequestDelegate!(http);

        Assert.Equal(200, http.Response.StatusCode);
        var item = (await BodyAsync(http)).GetProperty("items").EnumerateArray().Single();
        Assert.Equal(when, item.GetProperty("scheduledAt").GetDateTime());
    }

    public void Dispose()
    {
        var matchIds = createdMatches.ToArray();
        if (matchIds.Length > 0)
            db.Matches.Where(m => matchIds.Contains(m.Id)).ExecuteDelete();

        var tournamentIds = createdTournaments.ToArray();
        if (tournamentIds.Length > 0)
            db.Tournaments.Where(t => tournamentIds.Contains(t.Id)).ExecuteDelete();

        var userIds = createdUsers.ToArray();
        if (userIds.Length > 0)
            db.Users.Where(u => userIds.Contains(u.Id)).ExecuteDelete();

        db.Dispose();
    }
}
