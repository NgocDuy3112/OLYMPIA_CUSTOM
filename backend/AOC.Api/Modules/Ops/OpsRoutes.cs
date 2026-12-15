using Microsoft.AspNetCore.RateLimiting;
using AOC.Api.Http;

namespace AOC.Api.Modules.Ops;

public static class OpsRoutes
{
    public static IEndpointRouteBuilder MapOpsRoutes(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/health", async (HttpContext http) =>
        {
            var probe = http.RequestServices.GetRequiredService<HealthProbe>();
            var report = await probe.ProbeAsync(http.RequestAborted);
            http.Response.StatusCode = report.Ok ? 200 : 503;
            return Results.Json(report, JsonApi.Options);
        }).RequireRateLimiting("public60");

        app.MapGet("/portal/tournaments/{tournamentId}/matches/{matchId}/preflight", async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            var matchId = Validate.RouteUuid(http, "matchId");
            await AOC.Api.Modules.Matches.MatchEndpoints.RequireAsync(http, tournamentId, matchId, write: false);

            var service = http.RequestServices.GetRequiredService<PreflightService>();
            return Results.Json(
                await service.CheckAsync(Guid.Parse(matchId), http.RequestAborted),
                JsonApi.Options);
        });

        return app;
    }
}
