using System.Text.Json;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Api.Realtime;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Matches;

public static class MatchRoutes
{
    public static IEndpointRouteBuilder MapMatchRoutes(this IEndpointRouteBuilder app)
    {
        app.MapPost("/portal/tournaments/{tournamentId}/matches", async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            await TournamentAccess.RequireWriteAsync(http, tournamentId);
            var body = await Validate.ReadJsonBodyAsync(http);
            var service = http.RequestServices.GetRequiredService<MatchesService>();

            var input = MatchSchemas.ParseCreate(body);
            var row = await service.CreateMatchAsync(tournamentId, input);
            http.Response.StatusCode = 201;
            return Results.Json(row, JsonApi.Options);
        });

        app.MapGet("/portal/tournaments/{tournamentId}/matches", async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            await TournamentAccess.RequireViewAsync(http, tournamentId);
            var query = Validate.Query(http);
            var service = http.RequestServices.GetRequiredService<MatchesService>();

            var status = query.GetValueOrDefault("status");
            if (status is not null && status is not ("UPCOMING" or "LIVE" or "FINISHED"))
                throw ApiException.BadRequest("status must be one of UPCOMING, LIVE, FINISHED");

            var rows = await service.ListMatchesAsync(tournamentId, status, Pagination.ParsePage(query));
            return Results.Json(rows, JsonApi.Options);
        });

        app.MapGet("/portal/tournaments/{tournamentId}/matches/{matchId}", async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            var matchId = Validate.RouteUuid(http, "matchId");
            var scope = await MatchEndpoints.RequireAsync(http, tournamentId, matchId, write: false);
            var assembly = http.RequestServices.GetRequiredService<MatchAssemblyService>();

            var assemblyEvents = await assembly.EventsAsync(matchId);
            return Results.Json(MatchDetail.Of(scope.Scope.Match, assemblyEvents), JsonApi.Options);
        });

        app.MapPatch("/portal/tournaments/{tournamentId}/matches/{matchId}", async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            var matchId = Validate.RouteUuid(http, "matchId");
            await MatchEndpoints.RequireAsync(http, tournamentId, matchId, write: true);
            var body = await Validate.ReadJsonBodyAsync(http);
            var service = http.RequestServices.GetRequiredService<MatchesService>();

            var patch = MatchSchemas.ParseUpdate(body);
            var row = await service.UpdateMatchAsync(tournamentId, matchId, patch);

            if (patch.HasDiscord || patch.HasScheduledAt)
            {
                var audit = http.RequestServices.GetRequiredService<AuditService>();
                await audit.AuditAsync(http, AuditTarget.Match(matchId), "match_config_updated",
                    new { scheduledAt = patch.ScheduledAt, discord = patch.HasDiscord });
            }

            return Results.Json(row, JsonApi.Options);
        });

        // Q1: a manual announcement. Same guard as the config PATCH, because it is the same
        // operator action — and a real result, because "sent" must not be a guess.
        app.MapPost("/portal/tournaments/{tournamentId}/matches/{matchId}/announce", async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            var matchId = Validate.RouteUuid(http, "matchId");
            var scope = await MatchEndpoints.RequireAsync(http, tournamentId, matchId, write: true);
            var service = http.RequestServices.GetRequiredService<MatchesService>();
            var voice = http.RequestServices.GetRequiredService<AOC.Api.Modules.Discord.IDiscordVoice>();

            var sent = await service.AnnounceAsync(scope.Scope.Match, voice, http.RequestAborted);

            var audit = http.RequestServices.GetRequiredService<AuditService>();
            await audit.AuditAsync(http, AuditTarget.Match(matchId), "match_announced",
                new MatchAnnouncedAudit(sent.ChannelId, sent.MessageId, sent.ScheduledAt));

            return Results.Json(sent, JsonApi.Options);
        }).RequireRateLimiting("strict10");

        app.MapDelete("/portal/tournaments/{tournamentId}/matches/{matchId}/players/{userId}", async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            var matchId = Validate.RouteUuid(http, "matchId");
            var userId = Validate.RouteUuid(http, "userId");
            await MatchEndpoints.RequireAsync(http, tournamentId, matchId, write: true);
            var service = http.RequestServices.GetRequiredService<MatchesService>();

            await service.EjectSeatAsync(tournamentId, matchId, userId);

            // The ejected screen is still subscribed: one publish makes every screen of the
            // match re-read, and the seat that just lost its place lands on its own gate.
            var hub = http.RequestServices.GetRequiredService<MatchHubRegistry>();
            await hub.PublishAsync(matchId);

            var audit = http.RequestServices.GetRequiredService<AuditService>();
            await audit.AuditAsync(http, AuditTarget.Match(matchId), "seat_ejected",
                new SeatEjectedAudit(tournamentId, userId));

            http.Response.StatusCode = 204;
            return Results.Empty;
        });

        app.MapDelete("/portal/tournaments/{tournamentId}/matches/{matchId}", async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            var matchId = Validate.RouteUuid(http, "matchId");
            await http.RequireRoleAsync(Surface.PORTAL, "ADMIN");
            var service = http.RequestServices.GetRequiredService<MatchesService>();

            await service.RequireMatchScopeAsync(tournamentId, matchId);
            var deleted = await service.DeleteMatchAsync(tournamentId, matchId);

            // Whoever is watching this match is still on the socket: the publish is what
            // tells them the row is gone, so a player lands on "trận đã bị xoá" instead of
            // a frozen stage. A push that cannot build a view is logged and dropped.
            var hub = http.RequestServices.GetRequiredService<MatchHubRegistry>();
            await hub.PublishAsync(matchId);

            // The row is gone, so the audit points at nothing and carries the match in its
            // details instead: deleting a match that was on air has to leave a trace.
            var audit = http.RequestServices.GetRequiredService<AuditService>();
            await audit.AuditAsync(http, AuditTarget.None, "match_deleted",
                new MatchDeletedAudit(matchId, tournamentId, deleted.Label, deleted.Status.ToString()));

            http.Response.StatusCode = 204;
            return Results.Empty;
        });

        return app;
    }

    private sealed record SeatEjectedAudit(string TournamentId, string SeatEjected);

    private sealed record MatchAnnouncedAudit(string ChannelId, string MessageId, DateTime? ScheduledAt);

    private sealed record MatchDeletedAudit(string MatchId, string TournamentId, string Label, string Status);
}
