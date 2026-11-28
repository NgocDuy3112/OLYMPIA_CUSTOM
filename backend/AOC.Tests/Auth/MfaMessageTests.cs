using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Infrastructure.Audit;
using AOC.Api.Modules.Auth;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using Xunit;

namespace AOC.Tests.Auth;

public class MfaMessageTests
{
    private static readonly SessionTokens Tokens = new();

    /// <summary>No request context is needed: the audit reads the IP/UA off it, and the tests that
    /// care about the event assert on the persisted row instead.</summary>
    private static readonly HttpContext Http = new DefaultHttpContext();

    private static AuditService AuditFor(AOCDbContext db)
        => new(db, NullLogger<AuditService>.Instance, []);

    private static async Task<(UserEntity User, string? Password)> CreateUserAsync(
        AOCDbContext db, bool withPassword = true, bool disabled = false,
        bool totpEnabled = false)
    {
        var suffix = Guid.NewGuid().ToString("N")[..12];

        string? password = null;
        if (withPassword)
        {
            password = $"pw-{suffix}-long-enough";
        }

        var user = new UserEntity
        {
            Role = UserRole.PLAYER,
            Username = $"mfa-{suffix}",
            DisplayName = $"MFA Test {suffix}",
            PasswordHash = null,
            TotpSecret = null,
            TotpEnabledAt = null,
            DisabledAt = null
        };

        if (password is not null)
        {
            user.PasswordHash = await PasswordHasher.HashAsync(password);
        }
        if (totpEnabled)
        {
            user.TotpSecret = TotpService.NewTotpSecret();
            user.TotpEnabledAt = DateTime.UtcNow;
        }
        if (disabled)
        {
            user.DisabledAt = DateTime.UtcNow;
        }

        db.Users.Add(user);
        await db.SaveChangesAsync();
        return (user, password);
    }

    private static async Task RemoveAsync(AOCDbContext db, UserEntity user)
    {
        var tracked = await db.Users.FirstOrDefaultAsync(u => u.Id == user.Id);
        if (tracked is not null)
        {
            db.Users.Remove(tracked);
            await db.SaveChangesAsync();
        }
    }

    private static async Task<ApiException> CaptureAsync(Func<Task> fn)
    {
        try
        {
            await fn();
        }
        catch (ApiException ex)
        {
            return ex;
        }
        throw new InvalidOperationException("expected an ApiException");
    }


    [DbFact]
    public async Task UnknownUsername_UsesTheGenericCredentialsSentence()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var auth = new AuthService(db, Tokens, AuditFor(db));

        var ex = await CaptureAsync(() =>
            auth.StartLoginAsync(Surface.PORTAL, Http, $"ghost-{Guid.NewGuid():N}", "whatever"));

        Assert.Equal(401, ex.Status);
        Assert.Equal("Invalid username or password", ex.Message);
    }

    [DbFact]
    public async Task WrongPassword_SharesTheSameSentenceAsUnknownUser()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var (user, password) = await CreateUserAsync(db);
        try
        {
            var auth = new AuthService(db, Tokens, AuditFor(db));
            var ex = await CaptureAsync(() =>
                auth.StartLoginAsync(Surface.PORTAL, Http, user.Username, "definitely-wrong"));
            _ = password;

            Assert.Equal(401, ex.Status);
            Assert.Equal("Invalid username or password", ex.Message);
        }
        finally
        {
            await RemoveAsync(db, user);
        }
    }

    [DbFact]
    public async Task UserWithoutPasswordHash_SharesTheSameSentence()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var (user, _) = await CreateUserAsync(db, withPassword: false);
        try
        {
            var auth = new AuthService(db, Tokens, AuditFor(db));
            var ex = await CaptureAsync(() =>
                auth.StartLoginAsync(Surface.PORTAL, Http, user.Username, "anything"));

            Assert.Equal(401, ex.Status);
            Assert.Equal("Invalid username or password", ex.Message);
        }
        finally
        {
            await RemoveAsync(db, user);
        }
    }

    [DbFact]
    public async Task DisabledAccount_IsForbiddenWithItsOwnSentence()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var (user, password) = await CreateUserAsync(db, disabled: true);
        try
        {
            var auth = new AuthService(db, Tokens, AuditFor(db));
            var ex = await CaptureAsync(() =>
                auth.StartLoginAsync(Surface.PORTAL, Http, user.Username, password!));

            Assert.Equal(403, ex.Status);
            Assert.Equal("Account disabled", ex.Message);
        }
        finally
        {
            await RemoveAsync(db, user);
        }
    }

    [DbFact]
    public async Task FirstLogin_ReturnsEnrollStateWithAnOtpauthUri()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var (user, password) = await CreateUserAsync(db, totpEnabled: false);
        try
        {
            var auth = new AuthService(db, Tokens, AuditFor(db));
            var result = await auth.StartLoginAsync(Surface.PORTAL, Http, user.Username, password!);

            Assert.Equal("enroll", result.State);
            Assert.False(string.IsNullOrEmpty(result.PendingToken));
            Assert.StartsWith("otpauth://totp/", result.OtpauthUri);

            var reloaded = await db.Users.AsNoTracking().FirstAsync(u => u.Id == user.Id);
            Assert.False(string.IsNullOrEmpty(reloaded.TotpSecret));
        }
        finally
        {
            await RemoveAsync(db, user);
        }
    }

    [DbFact]
    public async Task EnrolledLogin_ReturnsMfaStateWithoutAnOtpauthUri()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var (user, password) = await CreateUserAsync(db, totpEnabled: true);
        try
        {
            var auth = new AuthService(db, Tokens, AuditFor(db));
            var result = await auth.StartLoginAsync(Surface.PORTAL, Http, user.Username, password!);

            Assert.Equal("mfa", result.State);
            Assert.False(string.IsNullOrEmpty(result.PendingToken));
            Assert.Null(result.OtpauthUri);
        }
        finally
        {
            await RemoveAsync(db, user);
        }
    }


    [DbFact]
    public async Task GarbagePendingToken_SaysTheLoginSessionExpired()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var auth = new AuthService(db, Tokens, AuditFor(db));

        var ex = await CaptureAsync(() =>
            auth.FinishMfaAsync(Surface.PORTAL, Http, "not-a-token", "123456"));

        Assert.Equal(401, ex.Status);
        Assert.Equal("Login session expired, start again", ex.Message);
    }

    [DbFact]
    public async Task WrongPurposeToken_SaysTheLoginSessionIsInvalid()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var auth = new AuthService(db, Tokens, AuditFor(db));

        var wrongPurpose = Tokens.SignPending(Surface.PORTAL,
            new PendingMfaToken(Guid.NewGuid().ToString(), "something-else"));
        var ex = await CaptureAsync(() =>
            auth.FinishMfaAsync(Surface.PORTAL, Http, wrongPurpose, "123456"));

        Assert.Equal(401, ex.Status);
        Assert.Equal("Invalid login session", ex.Message);
    }

    [DbFact]
    public async Task MismatchedCode_SaysThatCodeDidntMatch()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var (user, password) = await CreateUserAsync(db, totpEnabled: true);
        try
        {
            var auth = new AuthService(db, Tokens, AuditFor(db));
            var pending = (await auth.StartLoginAsync(
                Surface.PORTAL, Http, user.Username, password!)).PendingToken;

            var wrongCode = new OtpNet.Totp(
                System.Security.Cryptography.RandomNumberGenerator.GetBytes(20)).ComputeTotp();

            var ex = await CaptureAsync(() =>
                auth.FinishMfaAsync(Surface.PORTAL, Http, pending, wrongCode));

            Assert.Equal(401, ex.Status);
            Assert.Equal("That code didn't match", ex.Message);
        }
        finally
        {
            await RemoveAsync(db, user);
        }
    }

    [DbFact]
    public async Task ReusedCode_SaysItWasAlreadyUsed()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var (user, password) = await CreateUserAsync(db, totpEnabled: true);
        try
        {
            var auth = new AuthService(db, Tokens, AuditFor(db));
            var pending = (await auth.StartLoginAsync(
                Surface.PORTAL, Http, user.Username, password!)).PendingToken;

            var reloaded = await db.Users.AsNoTracking().FirstAsync(u => u.Id == user.Id);
            var code = CurrentCode(reloaded.TotpSecret!);

            var token = await auth.FinishMfaAsync(Surface.PORTAL, Http, pending, code);
            Assert.False(string.IsNullOrEmpty(token));

            var ex = await CaptureAsync(() =>
                auth.FinishMfaAsync(Surface.PORTAL, Http, pending, code));

            Assert.Equal(401, ex.Status);
            Assert.Equal("This code was already used", ex.Message);
        }
        finally
        {
            await RemoveAsync(db, user);
        }
    }

    [DbFact]
    public async Task ValidCode_ReturnsASessionToken()
    {
        await AuthTestDb.EnsureSchemaAsync();
        using var db = AuthTestDb.OpenDb();
        var (user, password) = await CreateUserAsync(db, totpEnabled: true);
        try
        {
            var auth = new AuthService(db, Tokens, AuditFor(db));
            var pending = (await auth.StartLoginAsync(
                Surface.PORTAL, Http, user.Username, password!)).PendingToken;

            var reloaded = await db.Users.AsNoTracking().FirstAsync(u => u.Id == user.Id);
            var token = await auth.FinishMfaAsync(
                Surface.PORTAL, Http, pending, CurrentCode(reloaded.TotpSecret!));

            Assert.Equal(3, token.Split('.').Length);
        }
        finally
        {
            await RemoveAsync(db, user);
        }
    }

    private static string CurrentCode(string secret)
        => new OtpNet.Totp(OtpNet.Base32Encoding.ToBytes(secret)).ComputeTotp();
}
