using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Api.Modules.Live;
using AOC.Api.Modules.Live.TieBreak;
using AOC.Api.Modules.Matches;
using AOC.Api.Modules.Questions;
using AOC.Api.Modules.Questions.Reads;
using AOC.Api.Realtime;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// POST /portal/tournaments/{t}/matches/{m}/live/control — the only door into a match that
/// already has a name on it. A console that walks in quietly is refused; a takeover goes on
/// the audit trail with both names, because "quyền điều khiển bị chiếm" must have an author.
/// </summary>
public class LiveControlRouteTests : IDisposable
{
    private const string Pattern = "/portal/tournaments/{tournamentId}/matches/{matchId}/live/control";

    private sealed record Seeded(WebApplication App, Guid TournamentId, Guid MatchId,
        Guid HolderId, Guid TakerId);

    private readonly AOCDbContext db = AuthTestDb.OpenDb();

    private async Task<Seeded> SeedAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var now = DateTime.UtcNow;

        var holder = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.OPERATOR,
            Username = $"ctl-holder-{Guid.NewGuid():N}"[..20],
            DisplayName = "Holder",
            CreatedAt = now,
            UpdatedAt = now
        };
        var taker = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.ADMIN,
            Username = $"ctl-taker-{Guid.NewGuid():N}"[..20],
            DisplayName = "Taker",
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.AddRange(holder, taker);
        await db.SaveChangesAsync();

        var tournamentId = Guid.NewGuid();
        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Control cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = holder.Id,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
            Format = JsonDefaults.Serialize(new TournamentFormat { CompetitorsPerMatch = 2 }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var matchId = Guid.NewGuid();
        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            ScheduledAt = now,
            Label = "Vòng 1",
            Status = MatchStatus.LIVE,
            Players = JsonDefaults.Serialize(Array.Empty<Seat>()),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(Array.Empty<MatchQuestion>()),
            // The desk stopped beating ten minutes ago — asleep, or on another page.
            ControllerId = holder.Id,
            ControllerHeartbeatAt = now.AddMinutes(-10),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var reader = new LiveReader(db);
        var matches = new MatchesService(db, new MatchAssemblyService(db));
        var tieBreak = new TieBreakService(db, new QuestionReadStore(db), reader, hub);

        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddSingleton(hub);
        builder.Services.AddSingleton(reader);
        builder.Services.AddSingleton(matches);
        builder.Services.AddSingleton(tieBreak);
        builder.Services.AddScoped<LiveService>();
        builder.Services.AddScoped<AOC.Infrastructure.Audit.AuditService>();

        var app = builder.Build();
        app.MapLiveRoutes();
        return new Seeded(app, tournamentId, matchId, holder.Id, taker.Id);
    }

    private static RouteEndpoint EndpointOf(WebApplication app)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == Pattern);

    private static async Task<(int Status, string Body)> PostAsync(
        Seeded seeded, Guid actorId, string role, string body)
    {
        var token = new SessionTokens().SignSession(Surface.PORTAL,
            new SessionTokenPayload(actorId.ToString(), role, 0));

        var http = new DefaultHttpContext { RequestServices = seeded.App.Services };
        http.Request.Method = "POST";
        http.Request.Path = Pattern
            .Replace("{tournamentId}", seeded.TournamentId.ToString())
            .Replace("{matchId}", seeded.MatchId.ToString());
        http.Request.RouteValues["tournamentId"] = seeded.TournamentId.ToString();
        http.Request.RouteValues["matchId"] = seeded.MatchId.ToString();
        http.Request.Headers.Cookie = $"{CookieNames.For(Surface.PORTAL)}={token}";
        http.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes(body));
        http.Request.ContentType = "application/json";
        http.Response.Body = new MemoryStream();

        var middleware = new ErrorHandlingMiddleware(
            EndpointOf(seeded.App).RequestDelegate!, NullLogger<ErrorHandlingMiddleware>.Instance);
        await middleware.InvokeAsync(http);

        http.Response.Body.Position = 0;
        using var text = new StreamReader(http.Response.Body);
        return (http.Response.StatusCode, await text.ReadToEndAsync());
    }

    [DbFact]
    public async Task A_quiet_desk_keeps_the_match_and_the_audit_names_the_one_who_took_it()
    {
        var seeded = await SeedAsync();
        try
        {
            var refused = await PostAsync(seeded, seeded.TakerId, "ADMIN", """{"takeover":false}""");
            Assert.Equal(409, refused.Status);

            db.ChangeTracker.Clear();
            Assert.Equal(seeded.HolderId, await db.Matches.AsNoTracking()
                .Where(m => m.Id == seeded.MatchId).Select(m => m.ControllerId).FirstAsync());
            Assert.Equal(0, await db.AuditEvents.AsNoTracking()
                .CountAsync(e => e.Action == "match_control_taken" && e.MatchId == seeded.MatchId));

            var taken = await PostAsync(seeded, seeded.TakerId, "ADMIN", """{"takeover":true}""");
            Assert.Equal(200, taken.Status);

            db.ChangeTracker.Clear();
            Assert.Equal(seeded.TakerId, await db.Matches.AsNoTracking()
                .Where(m => m.Id == seeded.MatchId).Select(m => m.ControllerId).FirstAsync());

            var row = await db.AuditEvents.AsNoTracking()
                .SingleAsync(e => e.Action == "match_control_taken" && e.MatchId == seeded.MatchId);
            Assert.Equal(seeded.TakerId, row.ActorId);
            Assert.Equal(seeded.HolderId.ToString(), row.Details!.Value.GetProperty("from").GetString());
            Assert.Equal(seeded.TakerId.ToString(), row.Details!.Value.GetProperty("to").GetString());
            Assert.True(row.Details!.Value.GetProperty("takeover").GetBoolean());
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    public void Dispose() => db.Dispose();
}
