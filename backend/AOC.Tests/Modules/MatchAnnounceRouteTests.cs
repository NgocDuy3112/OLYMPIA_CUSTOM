using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Api.Modules.Discord;
using AOC.Api.Modules.Live;
using AOC.Api.Modules.Matches;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

/// <summary>
/// BACKLOG #25 — the announce endpoint had tests at the service and at the component, but none at
/// the HTTP tier. The two things only that tier can prove are the guard (owner/admin, portal
/// session) and the audit row: both live in the route, not in the service.
/// </summary>
public class MatchAnnounceRouteTests : IDisposable
{
    private const string AnnouncePattern = "/portal/tournaments/{tournamentId}/matches/{matchId}/announce";
    private const string ChannelId = "111222333444555666";
    private const string MessageId = "777888999000111222";

    private sealed class FakeVoice : IDiscordVoice
    {
        public bool Enabled { get; init; } = true;

        public List<(string ChannelId, string Content)> Messages { get; } = [];

        public void PostApply(Guid matchId, string roundId,
            LiveRecord<JsonElement> record, LiveAction action)
        {
        }

        public void OnBuzz(Guid matchId)
        {
        }

        public Task<string?> SendMessageAsync(string channelId, string content,
            CancellationToken cancellationToken)
        {
            Messages.Add((channelId, content));
            return Task.FromResult<string?>(MessageId);
        }
    }

    private sealed record Seeded(
        WebApplication App, FakeVoice Voice, Guid OwnerId, Guid TournamentId, Guid MatchId);

    private readonly McpToolHarness harness = McpToolHarness.Open();
    private readonly AOCDbContext db;

    public MatchAnnounceRouteTests() => db = harness.Db;

    private async Task<Guid> SeedUserAsync(UserRole role)
    {
        var id = await harness.SeedUserAsync(role);
        // The session cookie carries the token version; the seeded row must agree with it.
        await db.Users.Where(u => u.Id == id).ExecuteUpdateAsync(setters =>
            setters.SetProperty(u => u.TokenVersion, 1));
        return id;
    }

    private async Task<Seeded> SeedAsync(UserRole ownerRole, MatchStatus status = MatchStatus.UPCOMING)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var ownerId = await SeedUserAsync(ownerRole);
        var tournamentId = await harness.SeedTournamentAsync(ownerId, Visibility.PRIVATE, "but-pha");
        var matchId = await harness.SeedMatchAsync(tournamentId, status);

        // The endpoint refuses a match with no announcement channel before it reaches Discord, so
        // the seed has to look like a configured match.
        await db.Matches.Where(m => m.Id == matchId).ExecuteUpdateAsync(setters => setters
            .SetProperty(m => m.Discord, JsonDefaults.Serialize(new MatchDiscord
            {
                AnnouncementChannelId = ChannelId
            })));
        db.ChangeTracker.Clear();

        var voice = new FakeVoice();
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddSingleton(new MatchesService(db, new MatchAssemblyService(db)));
        builder.Services.AddSingleton<IDiscordVoice>(voice);
        builder.Services.AddSingleton(new AuditService(db, NullLogger<AuditService>.Instance, []));

        var app = builder.Build();
        app.MapMatchRoutes();
        return new Seeded(app, voice, ownerId, tournamentId, matchId);
    }

    private static RouteEndpoint EndpointOf(WebApplication app, string method, string pattern)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == pattern
                                && endpoint.Metadata.GetMetadata<HttpMethodMetadata>()!
                                    .HttpMethods.Contains(method));

    private static DefaultHttpContext ContextFor(Seeded seeded, Guid? actorId, UserRole role)
    {
        var http = new DefaultHttpContext { RequestServices = seeded.App.Services };
        http.Request.Method = "POST";
        http.Request.Path = $"/portal/tournaments/{seeded.TournamentId}/matches/{seeded.MatchId}/announce";
        http.Request.RouteValues["tournamentId"] = seeded.TournamentId.ToString();
        http.Request.RouteValues["matchId"] = seeded.MatchId.ToString();
        if (actorId is { } id)
        {
            var token = new SessionTokens().SignSession(Surface.PORTAL,
                new SessionTokenPayload(id.ToString(), role.ToString(), 1));
            http.Request.Headers.Cookie = $"{CookieNames.For(Surface.PORTAL)}={token}";
        }

        http.Response.Body = new MemoryStream();
        return http;
    }

    /// <summary>
    /// Run the route inside the real error middleware so a refusal is observable as a status plus
    /// a typed body — the same shape the portal sees.
    /// </summary>
    private static async Task InvokeAsync(Seeded seeded, HttpContext http, string method)
    {
        var endpoint = EndpointOf(seeded.App, method, AnnouncePattern);
        var middleware = new ErrorHandlingMiddleware(
            endpoint.RequestDelegate!, NullLogger<ErrorHandlingMiddleware>.Instance);
        await middleware.InvokeAsync(http);
    }

    private static JsonElement BodyOf(HttpContext http)
    {
        http.Response.Body.Position = 0;
        return JsonDocument.Parse(http.Response.Body).RootElement.Clone();
    }

    [DbFact]
    public async Task The_owner_announces_and_the_route_records_the_audit_row()
    {
        var seeded = await SeedAsync(UserRole.OPERATOR);
        try
        {
            var http = ContextFor(seeded, seeded.OwnerId, UserRole.OPERATOR);
            await InvokeAsync(seeded, http, "POST");

            Assert.Equal(200, http.Response.StatusCode);
            var body = BodyOf(http);
            Assert.Equal(ChannelId, body.GetProperty("channelId").GetString());
            Assert.Equal(MessageId, body.GetProperty("messageId").GetString());
            Assert.StartsWith("AOC — Vòng 1", body.GetProperty("content").GetString());

            var row = await db.AuditEvents.AsNoTracking()
                .SingleAsync(e => e.Action == "match_announced" && e.MatchId == seeded.MatchId);
            Assert.Equal(seeded.OwnerId, row.ActorId);
            Assert.Equal(ChannelId, row.Details!.Value.GetProperty("channelId").GetString());
            Assert.Equal(MessageId, row.Details.Value.GetProperty("messageId").GetString());

            var match = await db.Matches.AsNoTracking().FirstAsync(m => m.Id == seeded.MatchId);
            var discord = JsonDefaults.Deserialize<MatchDiscord>(match.Discord!.Value)!;
            Assert.Equal(MessageId, discord.AnnouncementMessageId);
            Assert.Equal(ChannelId, discord.AnnouncementChannelId);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task An_operator_who_does_not_own_the_tournament_is_refused()
    {
        var seeded = await SeedAsync(UserRole.OPERATOR);
        var outsider = await SeedUserAsync(UserRole.OPERATOR);
        try
        {
            var http = ContextFor(seeded, outsider, UserRole.OPERATOR);
            await InvokeAsync(seeded, http, "POST");

            Assert.Equal(403, http.Response.StatusCode);
            Assert.Equal("FORBIDDEN", BodyOf(http).GetProperty("error").GetString());
            Assert.Empty(seeded.Voice.Messages);
            Assert.False(await db.AuditEvents.AsNoTracking()
                .AnyAsync(e => e.Action == "match_announced" && e.MatchId == seeded.MatchId));
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task A_player_session_cannot_announce()
    {
        var seeded = await SeedAsync(UserRole.OPERATOR);
        var playerId = await SeedUserAsync(UserRole.PLAYER);
        try
        {
            var http = ContextFor(seeded, playerId, UserRole.PLAYER);
            await InvokeAsync(seeded, http, "POST");

            Assert.Equal(403, http.Response.StatusCode);
            Assert.Empty(seeded.Voice.Messages);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task A_request_without_a_session_cookie_is_refused()
    {
        var seeded = await SeedAsync(UserRole.OPERATOR);
        try
        {
            var http = ContextFor(seeded, actorId: null, UserRole.PLAYER);
            await InvokeAsync(seeded, http, "POST");

            Assert.Equal(401, http.Response.StatusCode);
            Assert.Empty(seeded.Voice.Messages);
            Assert.False(await db.AuditEvents.AsNoTracking()
                .AnyAsync(e => e.Action == "match_announced" && e.MatchId == seeded.MatchId));
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    public void Dispose() => harness.Dispose();
}
