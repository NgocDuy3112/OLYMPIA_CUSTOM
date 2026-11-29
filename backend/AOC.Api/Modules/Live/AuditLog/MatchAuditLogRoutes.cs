using AOC.Api.Http;
using AOC.Infrastructure.Configuration;

namespace AOC.Api.Modules.Live;

public static class MatchAuditLogRoutes
{
    public static IEndpointRouteBuilder MapMatchAuditLogRoutes(this IEndpointRouteBuilder app)
    {
        app.MapGet("/portal/matches/{matchId}/audit-log", async (HttpContext http) =>
        {
            var user = await http.RequireRoleAsync(Surface.PORTAL, "ADMIN", "OPERATOR");
            var matchId = Validate.RouteUuid(http, "matchId");
            var query = MatchLogQuery.From(Validate.Query(http));
            var service = http.RequestServices.GetRequiredService<MatchAuditLogService>();
            return Results.Json(
                await service.ListAsync(Guid.Parse(matchId), user.Id, query.Limit, query.Before),
                JsonApi.Options);
        });

        return app;
    }
}
