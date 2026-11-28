using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Modules.Auth;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// An abandoned enrollment must not invalidate the QR the player already scanned: while
/// <c>TotpEnabledAt</c> is null the stored secret is reused, so a second login hands back the
/// same <c>otpauth://</c> URI. (Wave-3 cleanup: the secret used to be re-minted on every attempt.)
/// </summary>
public class LoginSecretReuseTests : IDisposable
{
    private static readonly SessionTokens Tokens = new();
    private static readonly HttpContext Http = new DefaultHttpContext();

    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> created = [];

    private async Task<(UserEntity User, string Password)> CreateUserAsync(bool totpEnabled)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..12];
        var password = $"pw-{suffix}-long-enough";
        var user = new UserEntity
        {
            Role = UserRole.OPERATOR,
            Username = $"reuse-{suffix}",
            DisplayName = $"Reuse {suffix}",
            PasswordHash = await PasswordHasher.HashAsync(password),
            TokenVersion = 1,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        if (totpEnabled)
        {
            user.TotpSecret = TotpService.NewTotpSecret();
            user.TotpEnabledAt = DateTime.UtcNow;
        }
        db.Users.Add(user);
        await db.SaveChangesAsync();
        created.Add(user.Id);
        return (user, password);
    }

    private AuthService Service()
        => new(db, Tokens, new AuditService(db, NullLogger<AuditService>.Instance, []));

    private string StoredSecret(Guid userId)
    {
        db.ChangeTracker.Clear();
        return db.Users.AsNoTracking().Single(u => u.Id == userId).TotpSecret!;
    }

    [DbFact]
    public async Task An_unconfirmed_enrollment_keeps_the_same_secret_across_logins()
    {
        var (user, password) = await CreateUserAsync(totpEnabled: false);
        var auth = Service();

        var first = await auth.StartLoginAsync(Surface.PORTAL, Http, user.Username, password);
        var afterFirst = StoredSecret(user.Id);
        var second = await auth.StartLoginAsync(Surface.PORTAL, Http, user.Username, password);

        Assert.Equal("enroll", first.State);
        Assert.Equal("enroll", second.State);
        Assert.Contains($"secret={afterFirst}", first.OtpauthUri!);
        Assert.Equal(first.OtpauthUri, second.OtpauthUri);
        Assert.Equal(afterFirst, StoredSecret(user.Id));
    }

    [DbFact]
    public async Task A_confirmed_enrollment_asks_for_a_code_instead_of_enrolling_again()
    {
        var (user, password) = await CreateUserAsync(totpEnabled: true);
        var auth = Service();

        var result = await auth.StartLoginAsync(Surface.PORTAL, Http, user.Username, password);

        Assert.Equal("mfa", result.State);
        Assert.Null(result.OtpauthUri);
        Assert.False(string.IsNullOrEmpty(result.PendingToken));
    }

    public void Dispose()
    {
        if (created.Count == 0) return;
        db.ChangeTracker.Clear();
        db.Users.RemoveRange(db.Users.Where(u => created.Contains(u.Id)));
        db.SaveChanges();
        db.Dispose();
        GC.SuppressFinalize(this);
    }
}
