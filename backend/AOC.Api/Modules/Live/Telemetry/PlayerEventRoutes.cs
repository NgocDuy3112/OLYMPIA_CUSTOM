using System.Text.Json;
using Microsoft.AspNetCore.RateLimiting;
using AOC.Api.Http;
using AOC.Api.Modules.Matches;
using AOC.Api.Shared;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Live;

public static class PlayerEventRoutes
{
    public static IEndpointRouteBuilder MapPlayerEventRoutes(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/matches/{matchId}/player-events", async (HttpContext http) =>
        {
            var user = await http.RequireAuthAsync(Surface.GAMEPLAY);
            var matchId = Validate.RouteUuid(http, "matchId");
            var matches = http.RequestServices.GetRequiredService<MatchesService>();
            var match = await matches.GetMatchByIdAsync(matchId);
            if (!MatchSeats.IsSeatedInMatch(match.PlayersList, user.Id))
                throw ApiException.Forbidden("you are not a player in this match");

            var body = await Validate.ReadJsonBodyAsync(http);
            var events = ParseEvents(body);
            var store = http.RequestServices.GetRequiredService<PlayerEventStore>();
            await store.AppendAsync(Guid.Parse(matchId), user.Id, events);
            await BroadcastAlertsAsync(http, matchId, user.Id, user.DisplayName, events);

            http.Response.StatusCode = 204;
            return Results.Empty;
        }).RequireRateLimiting("player-events");

        app.MapGet("/portal/tournaments/{tournamentId}/matches/{matchId}/player-log",
            async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            var matchId = Validate.RouteUuid(http, "matchId");
            await MatchEndpoints.RequireAsync(http, tournamentId, matchId, write: false);

            var query = http.Request.Query;
            Guid? playerId = null;
            if (query.TryGetValue("userId", out var rawPlayer) && Guid.TryParse(rawPlayer, out var seat))
                playerId = seat;
            Guid? questionId = null;
            if (query.TryGetValue("questionId", out var rawQuestion) && Guid.TryParse(rawQuestion, out var question))
                questionId = question;
            var limit = 500;
            if (query.TryGetValue("limit", out var rawLimit) && int.TryParse(rawLimit, out var given))
                limit = given;

            var store = http.RequestServices.GetRequiredService<PlayerEventStore>();
            var rows = await store.ReadAsync(Guid.Parse(matchId), playerId, questionId, limit);
            return Results.Json(new { items = rows }, JsonApi.Options);
        });

        return app;
    }

    private static readonly HashSet<string> AlertKinds = ["visibility", "ws_close", "ws_open"];

    private static async Task BroadcastAlertsAsync(
        HttpContext http, string matchId, Guid userId, string name, List<PlayerEventIn> events)
    {
        var hub = http.RequestServices.GetRequiredService<AOC.Api.Realtime.MatchHubRegistry>();
        foreach (var item in events.Where(e => AlertKinds.Contains(e.Kind)))
        {
            object alert = new
            {
                userId,
                name,
                kind = item.Kind,
                state = StateOf(item),
                questionId = item.QuestionId?.ToString(),
                at = (item.ClientAt ?? DateTime.UtcNow).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
            };
            await hub.BroadcastAsync(matchId, AOC.Api.Modules.Live.Protocol.PlayerAlert(alert), "console");
        }
    }

    private static string? StateOf(PlayerEventIn item)
    {
        if (item.Payload is not { ValueKind: JsonValueKind.Object } payload) return null;
        return payload.TryGetProperty("state", out var state) && state.ValueKind == JsonValueKind.String
            ? state.GetString()
            : null;
    }

    private static List<PlayerEventIn> ParseEvents(JsonElement body)
    {
        if (body.ValueKind != JsonValueKind.Object) throw ApiException.BadRequest("body must be an object");
        if (!body.TryGetProperty("events", out var raw) || raw.ValueKind != JsonValueKind.Array)
            throw ApiException.BadRequest("body must have an events array");

        var events = new List<PlayerEventIn>();
        foreach (var item in raw.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            if (!item.TryGetProperty("kind", out var kind) || kind.GetString() is not { } name) continue;

            Guid? questionId = null;
            if (item.TryGetProperty("questionId", out var q) && q.ValueKind == JsonValueKind.String
                && Guid.TryParse(q.GetString(), out var parsedQuestion))
                questionId = parsedQuestion;

            string? roundId = null;
            if (item.TryGetProperty("roundId", out var r) && r.ValueKind == JsonValueKind.String)
                roundId = r.GetString();

            JsonElement? payload = null;
            if (item.TryGetProperty("payload", out var p) && p.ValueKind == JsonValueKind.Object)
                payload = p;

            DateTime? clientAt = null;
            if (item.TryGetProperty("clientAt", out var at) && at.ValueKind == JsonValueKind.String
                && at.TryGetDateTime(out var parsedAt))
                clientAt = parsedAt;

            events.Add(new PlayerEventIn(name, questionId, roundId, payload, clientAt));
        }
        if (events.Count == 0) throw ApiException.BadRequest("events must not be empty");
        return events;
    }
}
