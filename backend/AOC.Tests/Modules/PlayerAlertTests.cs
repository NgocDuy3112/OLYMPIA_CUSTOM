using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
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

public class PlayerAlertTests
{
    private const string EventsPattern = "/api/matches/{matchId}/player-events";

    private sealed record Seeded(WebApplication App, Guid TournamentId, Guid MatchId, Guid SeatId, MatchHubRegistry Hub);

    private static async Task<Seeded> SeedAsync(AOCDbContext db)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var seatId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var matchId = Guid.NewGuid();

        db.Users.AddRange(
            new UserEntity
            {
                Id = ownerId,
                Role = UserRole.ADMIN,
                Username = $"alert-owner-{Guid.NewGuid():N}"[..24],
                DisplayName = "Owner",
                TokenVersion = 1,
                CreatedAt = now,
                UpdatedAt = now
            },
            new UserEntity
            {
                Id = seatId,
                Role = UserRole.PLAYER,
                Username = $"alert-a-{Guid.NewGuid():N}"[..20],
                DisplayName = "An",
                TokenVersion = 1,
                CreatedAt = now,
                UpdatedAt = now
            });
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Alert cup",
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
                new() { Kind = "user", UserId = seatId.ToString(), Seed = 1 }
            }),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(Array.Empty<MatchQuestion>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddSingleton(new MatchesService(db, new MatchAssemblyService(db)));
        builder.Services.AddSingleton(hub);
        builder.Services.AddScoped<PlayerEventStore>();

        var app = builder.Build();
        app.MapPlayerEventRoutes();
        return new Seeded(app, tournamentId, matchId, seatId, hub);
    }

    private static async Task<(int Status, List<Dictionary<string, object?>> Frames)> PostAsync(
        Seeded seeded, string body)
    {
        var frames = new List<Dictionary<string, object?>>();
        seeded.Hub.Subscribe(seeded.MatchId.ToString(), new HubSubscriber(
            MatchHubRegistry.ConsoleSubscriber,
            (_, _) => Task.CompletedTask,
            frame =>
            {
                frames.Add(frame);
                return Task.CompletedTask;
            },
            "console"));

        using var db = AuthTestDb.OpenDb();
        var http = new DefaultHttpContext
        {
            RequestServices = seeded.App.Services,
            Request =
            {
                Method = "POST",
                Path = $"/api/matches/{seeded.MatchId}/player-events",
                Body = new MemoryStream(Encoding.UTF8.GetBytes(body)),
                ContentType = "application/json"
            },
            Response = { Body = new MemoryStream() }
        };
        http.Request.RouteValues["matchId"] = seeded.MatchId.ToString();
        http.Request.Headers.Cookie =
            $"{CookieNames.For(Surface.GAMEPLAY)}=" +
            new SessionTokens().SignSession(Surface.GAMEPLAY,
                new SessionTokenPayload(seeded.SeatId.ToString(), "PLAYER", 1));

        var endpoint = ((IEndpointRouteBuilder)seeded.App).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(e => e.RoutePattern.RawText == EventsPattern);
        var middleware = new AOC.Api.Http.ErrorHandlingMiddleware(
            endpoint.RequestDelegate!, NullLogger<AOC.Api.Http.ErrorHandlingMiddleware>.Instance);
        await middleware.InvokeAsync(http);
        return (http.Response.StatusCode, frames);
    }

    [DbFact]
    public async Task A_hidden_tab_is_pushed_to_the_desk_the_moment_it_is_reported()
    {
        var seeded = await SeedAsync(AuthTestDb.OpenDb());
        try
        {
            var (status, frames) = await PostAsync(seeded,
                """{"events":[{"kind":"visibility","payload":{"state":"hidden"}}]}""");

            Assert.Equal(204, status);
            var frame = Assert.Single(frames);
            Assert.Equal("player_alert", frame["type"]);
            var alert = (Protocol.PlayerAlertFrame)frame["data"]!;
            var fields = System.Text.Json.JsonSerializer.SerializeToElement(alert.Alert);
            Assert.Equal("visibility", fields.GetProperty("kind").GetString());
            Assert.Equal("hidden", fields.GetProperty("state").GetString());
            Assert.Equal("An", fields.GetProperty("name").GetString());
            Assert.Equal(seeded.SeatId, fields.GetProperty("userId").GetGuid());
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task A_draft_is_traced_but_not_pushed_to_the_desk()
    {
        var seeded = await SeedAsync(AuthTestDb.OpenDb());
        try
        {
            var (status, frames) = await PostAsync(seeded,
                """{"events":[{"kind":"draft","payload":{"text":"Hà"}}]}""");

            Assert.Equal(204, status);
            Assert.Empty(frames);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }
}
