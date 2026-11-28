using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Modules.Admin;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// Q3 — an operator may be given an address when the admin invites them. Without one, the
/// forgot/reset-password flow can never reach them (it looks users up by email), which is why
/// the field exists at all. No verification flow ships in this wave: the address is stored
/// unverified and `emailVerified` stays false.
/// </summary>
public class OperatorEmailTests : IDisposable
{
    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> created = [];

    private AdminService Service() => new(db, new SessionTokens());

    private static JsonElement Body(object body)
        => JsonDocument.Parse(JsonSerializer.Serialize(body)).RootElement.Clone();

    private async Task<Guid> ExistingUserWithEmailAsync(string email)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var now = DateTime.UtcNow;
        var user = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = $"mail-holder-{suffix}",
            Email = email,
            DisplayName = "Mail Holder",
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        created.Add(user.Id);
        return user.Id;
    }

    [DbFact]
    public async Task An_invite_can_carry_an_email_and_the_list_returns_it()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var username = $"mail-op-{Guid.NewGuid().ToString("N")[..8]}";

        var createdOperator = await Service().CreateOperatorAsync(Body(new
        {
            username,
            email = "  Duy@Example.COM "
        }));
        created.Add(createdOperator.OperatorId);

        db.ChangeTracker.Clear();
        var stored = await db.Users.AsNoTracking().SingleAsync(u => u.Id == createdOperator.OperatorId);
        // Normalised the same way as every other door (shared PlayerProfileRules).
        Assert.Equal("duy@example.com", stored.Email);
        Assert.False(stored.EmailVerified);

        var listed = await Service().ListOperatorsAsync();
        Assert.Equal("duy@example.com",
            listed.Single(o => o.Id == createdOperator.OperatorId).Email);
    }

    [DbFact]
    public async Task The_email_stays_null_when_the_admin_skips_it()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var username = $"mail-none-{Guid.NewGuid().ToString("N")[..8]}";

        var createdOperator = await Service().CreateOperatorAsync(Body(new { username }));
        created.Add(createdOperator.OperatorId);

        db.ChangeTracker.Clear();
        Assert.Null((await db.Users.AsNoTracking()
            .SingleAsync(u => u.Id == createdOperator.OperatorId)).Email);
    }

    [DbFact]
    public async Task A_malformed_address_is_refused_before_anything_is_created()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var username = $"mail-bad-{Guid.NewGuid().ToString("N")[..8]}";

        var rejected = await Assert.ThrowsAsync<ApiException>(() =>
            Service().CreateOperatorAsync(Body(new { username, email = "duy@example" })));

        Assert.Equal(400, rejected.Status);
        Assert.Equal("/email: String does not match pattern", rejected.Message);
        db.ChangeTracker.Clear();
        Assert.False(await db.Users.AnyAsync(u => u.Username == username));
    }

    [DbFact]
    public async Task An_address_already_in_use_is_a_conflict_not_a_5xx()
    {
        var taken = $"taken-{Guid.NewGuid().ToString("N")[..8]}@example.com";
        await ExistingUserWithEmailAsync(taken);
        var username = $"mail-taken-{Guid.NewGuid().ToString("N")[..8]}";

        var rejected = await Assert.ThrowsAsync<ApiException>(() =>
            Service().CreateOperatorAsync(Body(new { username, email = taken.ToUpperInvariant() })));

        Assert.Equal(409, rejected.Status);
        Assert.Equal("Email này đã thuộc về một tài khoản khác.", rejected.Message);
        db.ChangeTracker.Clear();
        Assert.False(await db.Users.AnyAsync(u => u.Username == username));
    }

    [DbFact]
    public void The_operator_password_floor_has_one_source()
    {
        // Q2: AdminService keeps the name, the value lives in the shared rules.
        Assert.Equal(12, AdminService.MinPasswordLength);
    }

    public void Dispose()
    {
        if (created.Count == 0) return;
        db.ChangeTracker.Clear();
        db.OauthAccounts.RemoveRange(db.OauthAccounts.Where(a => created.Contains(a.UserId)));
        db.Users.RemoveRange(db.Users.Where(u => created.Contains(u.Id)));
        db.SaveChanges();
        db.Dispose();
        GC.SuppressFinalize(this);
    }
}
