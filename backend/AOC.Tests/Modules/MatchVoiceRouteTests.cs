using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Live;
using AOC.Api.Modules.Matches;
using AOC.Api.Realtime;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// The voice report is the one fact every live view shares, so the route that writes it is
/// worth a test at the tier that carries the guard: a seated device may report, a stranger may
/// not, and the row lands with the values it sent.
/// </summary>
public class MatchVoiceRouteTests
{
    private const string VoicePattern = "/api/matches/{matchId}/voice";

    private sealed record Seeded(WebApplication App, Guid TournamentId, Guid MatchId, Guid SeatedId, Guid StrangerId);

    private static async Task<Seeded> SeedAsync(AOCDbContext db)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var seatedId = Guid.NewGuid();
        var strangerId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var matchId = Guid.NewGuid();

        db.Users.AddRange(
            new UserEntity
            {
                Id = ownerId,
                Role = UserRole.ADMIN,
                Username = $"voice-owner-{Guid.NewGuid():N}"[..24],
                DisplayName = "Owner",
                TokenVersion = 1,
                CreatedAt = now,
                UpdatedAt = now
            },
            new UserEntity
            {
                Id = seatedId,
                Role = UserRole.PLAYER,
                Username = $"voice-a-{Guid.NewGuid():N}"[..20],
                DisplayName = "An",
                TokenVersion = 1,
                CreatedAt = now,
                UpdatedAt = now
            },
            new UserEntity
            {
                Id = strangerId,
                Role = UserRole.PLAYER,
                Username = $"voice-b-{Guid.NewGuid():N}"[..20],
                DisplayName = "Bình",
                TokenVersion = 1,
                CreatedAt = now,
                UpdatedAt = now
            });
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Voice cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new { }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Vòng 1",
            Status = MatchStatus.LIVE,
            Players = JsonDefaults.Serialize(new List<Seat>
            {
                new() { Kind = "user", UserId = seatedId.ToString(), Seed = 1 }
            }),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(Array.Empty<MatchQuestion>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddSingleton(new MatchesService(db, new MatchAssemblyService(db)));
        builder.Services.AddSingleton(new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance));

        var app = builder.Build();
        app.MapLiveRoutes();
        return new Seeded(app, tournamentId, matchId, seatedId, strangerId);
    }

    private static DefaultHttpContext ContextFor(Seeded seeded, Guid userId, string body)
    {
        var http = new DefaultHttpContext { RequestServices = seeded.App.Services };
        http.Request.Method = "POST";
        http.Request.Path = $"/api/matches/{seeded.MatchId}/voice";
        http.Request.RouteValues["matchId"] = seeded.MatchId.ToString();
        http.Request.Headers.Cookie =
            $"{CookieNames.For(Surface.GAMEPLAY)}=" +
            new SessionTokens().SignSession(Surface.GAMEPLAY,
                new SessionTokenPayload(userId.ToString(), "PLAYER", 1));
        http.Request.Body = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(body));
        http.Request.ContentType = "application/json";
        http.Response.Body = new MemoryStream();
        return http;
    }

    private static RouteEndpoint EndpointOf(WebApplication app)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == VoicePattern);

    private static async Task InvokeAsync(Seeded seeded, HttpContext http)
    {
        var endpoint = EndpointOf(seeded.App);
        var middleware = new AOC.Api.Http.ErrorHandlingMiddleware(
            endpoint.RequestDelegate!, NullLogger<AOC.Api.Http.ErrorHandlingMiddleware>.Instance);
        await middleware.InvokeAsync(http);
    }

    [DbFact]
    public async Task A_seated_device_reports_its_mic_and_deafen_state()
    {
        var seeded = await SeedAsync(AuthTestDb.OpenDb());
        try
        {
            var http = ContextFor(seeded, seeded.SeatedId, """{"micOn":false,"deafen":true}""");
            await InvokeAsync(seeded, http);

            Assert.Equal(204, http.Response.StatusCode);
            using var db = AuthTestDb.OpenDb();
            var row = await db.MatchVoices.AsNoTracking()
                .SingleAsync(v => v.MatchId == seeded.MatchId && v.UserId == seeded.SeatedId);
            Assert.False(row.MicOn);
            Assert.True(row.Deafen);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task A_stranger_cannot_report_voice_for_a_match_they_do_not_play()
    {
        var seeded = await SeedAsync(AuthTestDb.OpenDb());
        try
        {
            var http = ContextFor(seeded, seeded.StrangerId, """{"micOn":true,"deafen":false}""");
            await InvokeAsync(seeded, http);

            Assert.Equal(403, http.Response.StatusCode);
            using var db = AuthTestDb.OpenDb();
            Assert.False(await db.MatchVoices.AsNoTracking().AnyAsync(v => v.MatchId == seeded.MatchId));
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }
}
