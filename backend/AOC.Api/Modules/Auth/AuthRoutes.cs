using System.Text.RegularExpressions;
using Microsoft.AspNetCore.RateLimiting;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;

namespace AOC.Api.Modules.Auth;

public static class AuthRoutes
{
    private static readonly Regex CodePattern = new("^[0-9]{6}$", RegexOptions.Compiled);

    public static IEndpointRouteBuilder MapAuthRoutes(this IEndpointRouteBuilder app)
    {
        app.MapPost("/portal/auth/login", async (HttpContext http) =>
        {
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var username = Validate.RequiredString(body, "username", maxLength: 50, minLength: 1);
            var password = Validate.RequiredString(body, "password", maxLength: 256, minLength: 1);
            var auth = http.RequestServices.GetRequiredService<AuthService>();
            return Results.Json(await auth.StartLoginAsync(Surface.PORTAL, http, username, password), JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        app.MapPost("/portal/auth/mfa", async (HttpContext http) =>
        {
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var pendingToken = Validate.RequiredString(body, "pendingToken", minLength: 1);
            var code = Validate.RequiredString(body, "code", pattern: CodePattern);
            var auth = http.RequestServices.GetRequiredService<AuthService>();
            var token = await auth.FinishMfaAsync(Surface.PORTAL, http, pendingToken, code);
            Cookies.SetSession(http, Surface.PORTAL, token);
            return Results.Json(new { ok = true }, JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        // D2 (design-portal-account §6.4): replace the operator's authenticator after they prove
        // the account password — a lost phone must not lose the account. The answer carries a
        // pending token for the EXISTING confirm above instead of a second confirm endpoint: that
        // path already sets TotpEnabledAt on the first good code, for enrollment and re-enroll alike.
        app.MapPost("/portal/auth/mfa/reenroll", async (HttpContext http) =>
        {
            var user = await http.RequireRoleAsync(Surface.PORTAL, "ADMIN", "OPERATOR");
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var currentPassword = Validate.RequiredString(body, "currentPassword",
                maxLength: 256, minLength: 1);

            var service = http.RequestServices.GetRequiredService<PortalAccountService>();
            var tokens = http.RequestServices.GetRequiredService<SessionTokens>();
            var reenrolled = await service.ReenrollMfaAsync(user, currentPassword, tokens);

            var audit = http.RequestServices.GetRequiredService<AOC.Infrastructure.Audit.AuditService>();
            await audit.AuditAsync(http, AuditTarget.User(user.Id), "mfa_reenrolled",
                new { userId = user.Id, username = user.Username });

            return Results.Json(new
            {
                pendingToken = reenrolled.PendingToken,
                otpauthUri = reenrolled.OtpauthUri
            }, JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        app.MapGet("/portal/auth/me", async (HttpContext http) =>
        {
            var user = await http.RequireRoleAsync(Surface.PORTAL, "ADMIN", "OPERATOR");
            return Results.Json(PublicUsers.Of(user), JsonApi.Options);
        });

        // The portal twin of POST /api/auth/change-password: a portal operator only holds a
        // portal_session, so the gameplay route (RequireAuthAsync(GAMEPLAY)) can never serve them.
        app.MapPost("/portal/auth/change-password", async (HttpContext http) =>
        {
            var user = await http.RequireRoleAsync(Surface.PORTAL, "ADMIN", "OPERATOR");
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var currentPassword = Validate.OptionalString(body, "currentPassword", maxLength: 256);
            var newPassword = Validate.RequiredString(body, "newPassword", maxLength: 256, minLength: 1);

            var service = http.RequestServices.GetRequiredService<PortalAccountService>();
            var changed = await service.ChangePasswordAsync(user, currentPassword, newPassword);

            // Every older session dies with the bumped version; keep this one signed in on the
            // portal surface only (the gameplay cookie, if any, is now stale by design).
            var tokens = http.RequestServices.GetRequiredService<SessionTokens>();
            Cookies.SetSession(http, Surface.PORTAL, tokens.SignSession(Surface.PORTAL,
                new SessionTokenPayload(user.Id.ToString(), user.Role.ToString(), changed.TokenVersion)));

            var audit = http.RequestServices.GetRequiredService<AOC.Infrastructure.Audit.AuditService>();
            await audit.AuditAsync(http, AuditTarget.User(user.Id), "password_changed",
                new { userId = user.Id, username = user.Username, surface = "portal" });

            return Results.Json(new { ok = true, displayName = changed.DisplayName }, JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        app.MapPost("/portal/auth/logout", (HttpContext http) =>
        {
            Cookies.ClearSession(http, Surface.PORTAL);
            return Results.Json(new { ok = true }, JsonApi.Options);
        });

        app.MapGet("/api/auth/me", async (HttpContext http) =>
        {
            var user = await http.RequireAuthAsync(Surface.GAMEPLAY);
            return Results.Json(PublicUsers.Of(user), JsonApi.Options);
        });

        app.MapPost("/api/auth/logout", (HttpContext http) =>
        {
            Cookies.ClearSession(http, Surface.GAMEPLAY);
            return Results.Json(new { ok = true }, JsonApi.Options);
        });

        return app;
    }
}
