using AOC.Api.Http;

namespace AOC.Api.Modules.Matches;

public static class MatchQuestionUsageRoutes
{
    public static IEndpointRouteBuilder MapMatchQuestionUsageRoutes(this IEndpointRouteBuilder app)
    {
        app.MapGet("/portal/tournaments/{tournamentId}/matches/{matchId}/question-usage",
            async (HttpContext http) =>
        {
            var tournamentId = Validate.RouteUuid(http, "tournamentId");
            var matchId = Validate.RouteUuid(http, "matchId");
            await MatchEndpoints.RequireAsync(http, tournamentId, matchId, write: false);

            var service = http.RequestServices.GetRequiredService<MatchQuestionUsageService>();
            return Results.Json(new { items = await service.RowsAsync(Guid.Parse(matchId)) }, JsonApi.Options);
        });

        return app;
    }
}
