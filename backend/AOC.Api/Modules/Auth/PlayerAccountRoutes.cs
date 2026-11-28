using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Infrastructure.Email;

namespace AOC.Api.Modules.Auth;

public static class PlayerAccountRoutes
{
    public static IEndpointRouteBuilder MapPlayerAccountRoutes(this IEndpointRouteBuilder app)
    {
        app.MapPlayerProfileRoutes();
        app.MapAvatarRoutes();

        app.MapPost("/api/auth/register", async (HttpContext http) =>
        {
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var email = PlayerProfileRules.NormalizeEmail(
                Validate.RequiredString(body, "email", maxLength: PlayerProfileRules.EmailMax, minLength: 3));
            if (!PlayerProfileRules.EmailOk(email))
                throw ApiException.BadRequest("Email không hợp lệ.");
            var password = Validate.RequiredString(body, "password", maxLength: 256, minLength: 1);
            var passwordMin = PlayerProfileRules.PasswordMin(Surface.GAMEPLAY);
            if (password.Length < passwordMin)
                throw ApiException.BadRequest($"Mật khẩu cần ít nhất {passwordMin} ký tự.");
            var displayName = Validate.OptionalString(body, "displayName", maxLength: PlayerProfileRules.DisplayNameMax);

            var db = http.RequestServices.GetRequiredService<AOCDbContext>();
            var tokens = http.RequestServices.GetRequiredService<SessionTokens>();

            var taken = await db.Users.AnyAsync(u => u.Email != null && u.Email.ToLower() == email);
            if (taken) throw ApiException.Conflict("Email này đã được dùng — hãy đăng nhập.");

            var name = string.IsNullOrWhiteSpace(displayName) ? email.Split('@')[0] : displayName.Trim();
            var user = new UserEntity
            {
                Role = UserRole.PLAYER,
                Username = await Usernames.PickUsernameAsync(db, name),
                Email = email,
                DisplayName = name,
                PasswordHash = await PasswordHasher.HashAsync(password)
            };
            db.Users.Add(user);
            await db.SaveChangesAsync();

            Cookies.SetSession(http, Surface.GAMEPLAY, tokens.SignSession(Surface.GAMEPLAY,
                new SessionTokenPayload(user.Id.ToString(), user.Role.ToString(), user.TokenVersion)));
            return Results.Json(new { ok = true, displayName = user.DisplayName }, JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        app.MapPost("/api/auth/login", async (HttpContext http) =>
        {
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var email = Validate.RequiredString(body, "email", maxLength: 256, minLength: 1)
                .Trim()
                .ToLowerInvariant();
            var password = Validate.RequiredString(body, "password", maxLength: 256, minLength: 1);

            var db = http.RequestServices.GetRequiredService<AOCDbContext>();
            var tokens = http.RequestServices.GetRequiredService<SessionTokens>();

            var user = await db.Users.FirstOrDefaultAsync(u =>
                (u.Email != null && u.Email.ToLower() == email) || u.Username.ToLower() == email);
            var invalid = () => ApiException.Unauthorized("Email hoặc mật khẩu không đúng.");
            // Unknown account: nothing to point an audit event at, so no event.
            if (user is null) throw invalid();

            if (user.PasswordHash is null || !await PasswordHasher.VerifyAsync(user.PasswordHash, password))
            {
                var failed = http.RequestServices.GetRequiredService<AuditService>();
                await failed.AuditAsync(http, actorId: null, AuditTarget.User(user.Id), "auth_login_failed",
                    new { surface = "GAMEPLAY", username = user.Username });
                throw invalid();
            }
            if (user.DisabledAt is not null) throw ApiException.Forbidden("Tài khoản đã bị vô hiệu.");

            Cookies.SetSession(http, Surface.GAMEPLAY, tokens.SignSession(Surface.GAMEPLAY,
                new SessionTokenPayload(user.Id.ToString(), user.Role.ToString(), user.TokenVersion)));
            return Results.Json(new { ok = true, displayName = user.DisplayName }, JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        // The rules live in PasswordChangeService, which the portal twin shares (design-review §J4);
        // what stays here is the surface: the guard above, the gameplay cookie, this audit line.
        app.MapPost("/api/auth/change-password", async (HttpContext http) =>
        {
            var user = await http.RequireAuthAsync(Surface.GAMEPLAY);
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var currentPassword = Validate.OptionalString(body, "currentPassword", maxLength: 256);
            var newPassword = Validate.RequiredString(body, "newPassword", maxLength: 256, minLength: 1);

            var db = http.RequestServices.GetRequiredService<AOCDbContext>();
            var tokens = http.RequestServices.GetRequiredService<SessionTokens>();

            var changed = await new PasswordChangeService(db)
                .ChangeAsync(user, Surface.GAMEPLAY, currentPassword, newPassword);

            // Every older session dies with the bumped version; keep this one signed in on the
            // surface it came from (the portal cookie, if any, is now stale by design).
            Cookies.SetSession(http, Surface.GAMEPLAY, tokens.SignSession(Surface.GAMEPLAY,
                new SessionTokenPayload(user.Id.ToString(), user.Role.ToString(), changed.TokenVersion)));

            var audit = http.RequestServices.GetRequiredService<AOC.Infrastructure.Audit.AuditService>();
            await audit.AuditAsync(http, AuditTarget.User(user.Id), "password_changed",
                new { userId = user.Id, username = user.Username, surface = "gameplay" });

            return Results.Json(new { ok = true, displayName = changed.DisplayName }, JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        app.MapPost("/api/auth/forgot-password", async (HttpContext http) =>
        {
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var email = Validate.RequiredString(body, "email", maxLength: 256, minLength: 1);
            var db = http.RequestServices.GetRequiredService<AOCDbContext>();
            var sender = http.RequestServices.GetRequiredService<IEmailService>();
            await new PasswordResetService(db, sender).RequestResetAsync(email, http.RequestAborted);
            return Results.Json(new { ok = true }, JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        app.MapPost("/api/auth/reset-password", async (HttpContext http) =>
        {
            var body = Validate.Object(await Validate.ReadJsonBodyAsync(http));
            var email = Validate.RequiredString(body, "email", maxLength: 256, minLength: 1);
            var code = Validate.RequiredString(body, "code", maxLength: 32, minLength: 1);
            var newPassword = Validate.RequiredString(body, "newPassword", maxLength: 256, minLength: 1);
            var db = http.RequestServices.GetRequiredService<AOCDbContext>();
            var sender = http.RequestServices.GetRequiredService<IEmailService>();
            await new PasswordResetService(db, sender)
                .ResetPasswordAsync(email, code, newPassword, http.RequestAborted);
            return Results.Json(new { ok = true }, JsonApi.Options);
        }).RequireRateLimiting("strict10").DisableAntiforgery();

        app.MapGet("/api/me/match", async (HttpContext http) =>
        {
            var user = await http.RequireAuthAsync(Surface.GAMEPLAY);
            var db = http.RequestServices.GetRequiredService<AOCDbContext>();

            var needle = System.Text.Json.JsonSerializer.Serialize(
                new[] { new { userId = user.Id.ToString() } });

            await using var connection = await RawSql.OpenAsync(db);
            await using var command = connection.CreateCommand();
            command.CommandText = """
                SELECT m.id, m.label, m.status::text, m.scheduled_at, t.slug, t.id, t.name
                  FROM matches m
                  JOIN tournaments t ON t.id = m.tournament_id
                 WHERE (m.status = 'UPCOMING' OR m.status = 'LIVE')
                   AND m.players @> @needle::jsonb
                 ORDER BY m.scheduled_at DESC
                 LIMIT 5
                """;
            var param = command.CreateParameter();
            param.ParameterName = "needle";
            param.Value = needle;
            command.Parameters.Add(param);

            var items = new List<object>();
            await using var reader = await command.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                items.Add(new
                {
                    matchId = reader.GetGuid(0),
                    label = reader.GetString(1),
                    status = reader.GetString(2),
                    // Migration 0035 made `scheduled_at` nullable; a match with no clock yet is
                    // a normal row, so the read must not throw on SQL NULL (BACKLOG #26).
                    scheduledAt = reader.IsDBNull(3) ? (DateTime?)null : reader.GetDateTime(3),
                    slug = reader.GetString(4),
                    tournamentId = reader.GetGuid(5).ToString(),
                    tournamentName = reader.GetString(6)
                });
            }

            return Results.Json(new { items }, JsonApi.Options);
        });

        return app;
    }
}
