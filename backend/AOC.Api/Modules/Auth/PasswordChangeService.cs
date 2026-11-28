using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Auth;

/// <summary>
/// The single change-password core behind both surfaces (design-review §J4): the gameplay
/// route (<c>POST /api/auth/change-password</c>, <c>gameplay_session</c>) and the portal one
/// (<c>POST /portal/auth/change-password</c>, <c>portal_session</c>) used to carry two copies
/// of the same five rules. Each route keeps what is surface-specific — its guard, the cookie
/// it re-signs and the audit line — and delegates the rules here.
///
/// <para>The floor is per surface (<see cref="PlayerProfileRules.PasswordMin"/>): an operator
/// credential guards the whole portal, a contestant types on a tablet.</para>
/// </summary>
public sealed class PasswordChangeService(AOCDbContext db)
{
    public sealed record Changed(int TokenVersion, string DisplayName);

    public async Task<Changed> ChangeAsync(
        UserEntity user, Surface surface, string? currentPassword, string newPassword)
    {
        var min = PlayerProfileRules.PasswordMin(surface);
        if (newPassword.Length < min)
            throw ApiException.BadRequest($"Mật khẩu cần ít nhất {min} ký tự.");

        var tracked = await db.Users.FirstAsync(u => u.Id == user.Id);

        // No stored hash = an account that never set one (an unaccepted invite, or a
        // Google-only player): the first password needs no proof of the one that is not there.
        if (tracked.PasswordHash is not null)
        {
            if (currentPassword is null)
                throw ApiException.BadRequest("Hãy nhập mật khẩu hiện tại.");
            if (!await PasswordHasher.VerifyAsync(tracked.PasswordHash, currentPassword))
                throw ApiException.Unauthorized("Mật khẩu hiện tại không đúng.");
            if (currentPassword == newPassword)
                throw ApiException.BadRequest("Mật khẩu mới phải khác mật khẩu hiện tại.");
        }

        var tokenVersion = tracked.TokenVersion + 1;
        tracked.PasswordHash = await PasswordHasher.HashAsync(newPassword);
        tracked.TokenVersion = tokenVersion;
        tracked.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return new Changed(tokenVersion, tracked.DisplayName);
    }
}
