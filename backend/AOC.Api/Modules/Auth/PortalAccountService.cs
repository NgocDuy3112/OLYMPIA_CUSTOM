using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Modules.Admin;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Auth;

/// <summary>
/// The portal side of "change your own password" (design-review P2). It exists because the
/// gameplay route cannot serve an operator: that one runs on <c>Surface.GAMEPLAY</c> and reads
/// the <c>gameplay_session</c> cookie, while an operator only ever holds <c>portal_session</c>.
///
/// Same rule as the gameplay twin: verify the current password unless the account has none
/// yet (an invite accepted late), then rotate the hash and bump <c>TokenVersion</c> so every
/// older session — on both surfaces — dies. The operator floor is 12
/// (<see cref="AdminService.MinPasswordLength"/>), one step above the player floor.
/// </summary>
public sealed class PortalAccountService(AOCDbContext db)
{
    public sealed record Changed(int TokenVersion, string DisplayName);

    public async Task<Changed> ChangePasswordAsync(
        UserEntity user, string? currentPassword, string newPassword)
    {
        if (newPassword.Length < AdminService.MinPasswordLength)
            throw ApiException.BadRequest(
                $"Mật khẩu cần ít nhất {AdminService.MinPasswordLength} ký tự.");

        var tracked = await db.Users.FirstAsync(u => u.Id == user.Id);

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
        tracked.MustChangePassword = false;
        tracked.TokenVersion = tokenVersion;
        tracked.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return new Changed(tokenVersion, tracked.DisplayName);
    }
}
