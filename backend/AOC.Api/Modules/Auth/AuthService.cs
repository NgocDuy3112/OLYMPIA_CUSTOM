using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Auth;

public sealed class AuthService(AOCDbContext db, SessionTokens tokens, AuditService audit)
{
    public sealed record LoginResult(string State, string? PendingToken, string? OtpauthUri);

    public async Task<LoginResult> StartLoginAsync(
        Surface surface, HttpContext http, string username, string password)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Username == username);

        // Unknown username: nothing to point an audit event at, so no event (never a made-up actor).
        if (user is null) throw Invalid();

        if (user.PasswordHash is null || !await PasswordHasher.VerifyAsync(user.PasswordHash, password))
        {
            await audit.AuditAsync(http, actorId: null, AuditTarget.User(user.Id), "auth_login_failed",
                new { surface = surface.ToString(), username = user.Username });
            throw Invalid();
        }

        if (user.DisabledAt is not null) throw ApiException.Forbidden("Account disabled");

        var pendingToken = tokens.SignPending(surface, new PendingMfaToken(user.Id.ToString(), "mfa"));

        if (user.TotpEnabledAt is null)
        {
            // Reuse an unconfirmed secret: abandoning an enroll (or a re-enroll) half-way must not
            // invalidate the QR the player already scanned — they get the same one back.
            var secret = user.TotpSecret;
            if (secret is null)
            {
                secret = TotpService.NewTotpSecret();
                user.TotpSecret = secret;
                user.UpdatedAt = DateTime.UtcNow;
                await db.SaveChangesAsync();
            }

            return new LoginResult("enroll", pendingToken, TotpService.OtpauthUri(secret, username));
        }

        return new LoginResult("mfa", pendingToken, null);
    }

    private static ApiException Invalid() => ApiException.Unauthorized("Invalid username or password");

    public async Task<string> FinishMfaAsync(
        Surface surface, HttpContext http, string pendingToken, string code)
    {
        PendingMfaToken pending;
        try
        {
            pending = tokens.VerifyPending(surface, pendingToken);
        }
        catch
        {
            throw ApiException.Unauthorized("Login session expired, start again");
        }
        if (pending.Purpose != "mfa")
            throw ApiException.Unauthorized("Invalid login session");

        if (!Guid.TryParse(pending.Sub, out var userId))
            throw ApiException.Unauthorized("Login session expired, start again");

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId);
        if (user is null || user.TotpSecret is null)
            throw ApiException.Unauthorized("Login session expired, start again");
        if (user.DisabledAt is not null) throw ApiException.Forbidden("Account disabled");

        var verification = TotpService.VerifyTotpCode(user.TotpSecret, code, user.TotpLastUsedStep);
        if (!verification.Ok)
        {
            // `reason` is internal (mismatch vs reused) — the client only ever sees one message.
            await audit.AuditAsync(http, actorId: null, AuditTarget.User(user.Id), "auth_mfa_failed",
                new { surface = surface.ToString(), reason = verification.Reason });
            throw ApiException.Unauthorized(
                verification.Reason == "reused"
                    ? "This code was already used"
                    : "That code didn't match");
        }

        user.TotpLastUsedStep = verification.Step;
        if (user.TotpEnabledAt is null) user.TotpEnabledAt = DateTime.UtcNow;
        user.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return tokens.SignSession(surface,
            new SessionTokenPayload(user.Id.ToString(), user.Role.ToString(), user.TokenVersion));
    }
}
