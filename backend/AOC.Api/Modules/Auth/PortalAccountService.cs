using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Auth;

/// <summary>
/// Portal self-service account operations for the signed-in operator (design-review P2, P3,
/// D2). It exists because the gameplay twins cannot serve an operator: those run on
/// <c>Surface.GAMEPLAY</c> and read <c>gameplay_session</c>, while an operator only ever holds
/// <c>portal_session</c>.
///
/// <para>Change-password is a thin adapter over <see cref="PasswordChangeService"/> — the one
/// core both surfaces share; the floor comes from there too (operator 12, player 8).</para>
/// </summary>
public sealed class PortalAccountService(AOCDbContext db)
{
    public sealed record Changed(int TokenVersion, string DisplayName);

    /// <summary>What the MFA re-enroll hands back: a pending token for the EXISTING confirm
    /// endpoint (<c>POST /portal/auth/mfa</c>) plus the new secret's QR.</summary>
    public sealed record MfaReenroll(string PendingToken, string OtpauthUri);

    public async Task<Changed> ChangePasswordAsync(
        UserEntity user, string? currentPassword, string newPassword)
    {
        var changed = await new PasswordChangeService(db)
            .ChangeAsync(user, Surface.PORTAL, currentPassword, newPassword);
        return new Changed(changed.TokenVersion, changed.DisplayName);
    }

    /// <summary>
    /// D2 — replace the operator's authenticator (new phone, lost device) after proving they
    /// still know the account password. The secret is rotated and <c>TotpEnabledAt</c> cleared,
    /// so the account reads as "MFA pending" until the new device sends its first good code
    /// through <see cref="AuthService.FinishMfaAsync"/> — the same confirm the first-time
    /// enrollment uses, which is also what sets <c>TotpEnabledAt</c> again.
    ///
    /// <para><c>TokenVersion</c> is deliberately untouched: the operator is in a live session,
    /// and bumping it here would sign them out mid-flow before the new device is confirmed.
    /// The confirm step does not bump it either; the rotated secret already invalidates every
    /// other device's ability to produce a valid code.</para>
    /// </summary>
    public async Task<MfaReenroll> ReenrollMfaAsync(
        UserEntity user, string currentPassword, SessionTokens tokens)
    {
        var tracked = await db.Users.FirstAsync(u => u.Id == user.Id);

        // A lost password is the invite-recovery path (design-review Q1), not this endpoint.
        if (tracked.PasswordHash is null)
            throw ApiException.BadRequest(
                "Tài khoản chưa có mật khẩu — hãy dùng link mời để đặt lại.");
        if (!await PasswordHasher.VerifyAsync(tracked.PasswordHash, currentPassword))
            throw ApiException.Unauthorized("Mật khẩu hiện tại không đúng.");

        var secret = TotpService.NewTotpSecret();
        tracked.TotpSecret = secret;
        tracked.TotpEnabledAt = null;
        tracked.TotpLastUsedStep = null;
        tracked.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        var pending = tokens.SignPending(Surface.PORTAL,
            new PendingMfaToken(tracked.Id.ToString(), "mfa"));
        return new MfaReenroll(pending,
            TotpService.OtpauthUri(secret, tracked.Username));
    }
}
