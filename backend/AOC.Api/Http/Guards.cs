using Microsoft.EntityFrameworkCore;
using AOC.Api.Shared;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Http;

public static class Guards
{
    public const string SessionUserKey = "sessionUser";

    public static async Task<UserEntity> AuthenticateAsync(HttpContext http, Surface surface)
    {
        var db = http.RequestServices.GetRequiredService<AOCDbContext>();
        var tokens = http.RequestServices.GetRequiredService<SessionTokens>();

        var cookieName = CookieNames.For(surface);
        if (!http.Request.Cookies.TryGetValue(cookieName, out var token) || string.IsNullOrEmpty(token))
            throw ApiException.Unauthorized("Missing session cookie");

        SessionTokenPayload payload;
        try
        {
            payload = tokens.VerifySession(surface, token);
        }
        catch
        {
            throw ApiException.Unauthorized("Invalid or expired session");
        }

        if (!Guid.TryParse(payload.Sub, out var userId))
            throw ApiException.Unauthorized("Account not found");

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId)
            ?? throw ApiException.Unauthorized("Account not found");
        if (user.DisabledAt is not null)
            throw ApiException.Unauthorized("Account disabled");
        if (user.TokenVersion != payload.TokenVersion)
            throw ApiException.Unauthorized("Session revoked");

        return user;
    }

    public static async Task<UserEntity> RequireAuthAsync(this HttpContext http, Surface surface)
    {
        var user = await AuthenticateAsync(http, surface);
        http.Items[SessionUserKey] = user;
        return user;
    }

    public static async Task<UserEntity> RequireRoleAsync(
        this HttpContext http, Surface surface, params string[] roles)
    {
        var user = await AuthenticateAsync(http, surface);
        if (!roles.Contains(user.Role.ToString()))
            throw ApiException.Forbidden("Insufficient role");

        http.Items[SessionUserKey] = user;
        return user;
    }

    public static UserEntity SessionUser(this HttpContext http)
        => (UserEntity)http.Items[SessionUserKey]!;
}
