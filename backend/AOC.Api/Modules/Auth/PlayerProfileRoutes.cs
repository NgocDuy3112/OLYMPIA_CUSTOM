using Microsoft.AspNetCore.RateLimiting;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Configuration;

namespace AOC.Api.Modules.Auth;

public static class PlayerProfileRoutes
{
    /// <summary>
    /// A player editing their own profile. The route is not under <c>/api/auth/me/…</c>: the
    /// reads live there, and a write belongs on its own path, next to the other self-service
    /// writes (<c>/api/auth/change-password</c>, <c>/api/auth/avatar</c>).
    /// </summary>
    public static IEndpointRouteBuilder MapPlayerProfileRoutes(this IEndpointRouteBuilder app)
    {
        app.MapPatch("/api/auth/profile", async (HttpContext http) =>
        {
            var user = await http.RequireAuthAsync(Surface.GAMEPLAY);
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));

            var profiles = ActivatorUtilities.CreateInstance<PlayerProfileService>(http.RequestServices);
            var applied = await profiles.ApplyAsync(user.Id, body);

            var audit = http.RequestServices.GetRequiredService<AuditService>();
            await audit.AuditAsync(http, AuditTarget.User(applied.UserId), "player_updated",
                new PlayerUpdatedAudit(applied.UserId, applied.DisplayName, "self", applied.Fields));

            return Results.Json(new
            {
                userId = applied.UserId,
                displayName = applied.DisplayName,
                discordId = applied.DiscordId
            }, JsonApi.Options);
        }).RequireRateLimiting("public60");

        return app;
    }

    /// <summary>Same action name as the Players desk, distinguished by <c>source</c>.</summary>
    private sealed record PlayerUpdatedAudit(
        Guid PlayerId, string DisplayName, string Source, IReadOnlyList<string> Fields);
}
