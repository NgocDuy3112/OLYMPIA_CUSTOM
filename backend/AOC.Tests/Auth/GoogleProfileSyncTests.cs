using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Auth;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Infrastructure.Oidc;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// Google is a door, not the owner of the profile: once a player can rename themselves at
/// /settings, syncing the Google name at every login would swallow the change (design-review
/// J6 / owner decision Q8). The avatar is still filled while it is empty — it is nullable, so
/// "never set one" is distinguishable from "set one".
/// </summary>
public class GoogleProfileSyncTests : IDisposable
{
    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> created = [];

    private async Task<(UserEntity User, string Sub)> LinkedPlayerAsync(
        string displayName, string? avatarUrl)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var sub = $"google-sub-{suffix}";
        var now = DateTime.UtcNow;
        var user = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = $"google-{suffix}",
            Email = $"google-{suffix}@example.com",
            EmailVerified = true,
            DisplayName = displayName,
            AvatarUrl = avatarUrl,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        created.Add(user.Id);
        db.OauthAccounts.Add(new OauthAccountEntity
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Provider = "google",
            Sub = sub,
            CreatedAt = now
        });
        await db.SaveChangesAsync();
        return (user, sub);
    }

    private static GoogleClaims ClaimsOf(string sub, string? name = null, string? picture = null) => new()
    {
        Sub = sub,
        Email = $"whoever-{sub}@example.com",
        EmailVerified = true,
        Name = name,
        Picture = picture
    };

    private async Task<UserEntity> ReloadAsync(Guid userId)
    {
        db.ChangeTracker.Clear();
        return await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
    }

    [DbFact]
    public async Task A_linked_player_keeps_the_name_they_chose()
    {
        var (user, sub) = await LinkedPlayerAsync("Ngọc Duy", "https://cdn.example/me.png");
        try
        {
            var signedIn = await new GoogleAuthService(db).FindOrCreatePlayerAsync(
                ClaimsOf(sub, name: "Duy Nguyễn (Google)", picture: "https://google.example/pic.png"));

            Assert.Equal(user.Id, signedIn.Id);
            var stored = await ReloadAsync(user.Id);
            Assert.Equal("Ngọc Duy", stored.DisplayName);
            Assert.Equal("https://cdn.example/me.png", stored.AvatarUrl);
        }
        finally
        {
            Cleanup();
        }
    }

    [DbFact]
    public async Task A_linked_player_without_an_avatar_still_gets_the_google_picture()
    {
        var (user, sub) = await LinkedPlayerAsync("Chưa có ảnh", null);
        try
        {
            await new GoogleAuthService(db).FindOrCreatePlayerAsync(
                ClaimsOf(sub, name: "Chưa có ảnh", picture: "https://google.example/pic.png"));

            Assert.Equal("https://google.example/pic.png", (await ReloadAsync(user.Id)).AvatarUrl);
        }
        finally
        {
            Cleanup();
        }
    }

    [DbFact]
    public async Task A_linked_player_without_a_google_picture_keeps_their_own()
    {
        var (user, sub) = await LinkedPlayerAsync("Có ảnh", "https://cdn.example/mine.png");
        try
        {
            await new GoogleAuthService(db).FindOrCreatePlayerAsync(ClaimsOf(sub, picture: null));

            Assert.Equal("https://cdn.example/mine.png", (await ReloadAsync(user.Id)).AvatarUrl);
        }
        finally
        {
            Cleanup();
        }
    }

    [DbFact]
    public async Task A_new_google_player_still_takes_the_google_name_and_picture()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var sub = $"google-new-{Guid.NewGuid().ToString("N")[..10]}";
        try
        {
            var created = await new GoogleAuthService(db).FindOrCreatePlayerAsync(
                ClaimsOf(sub, name: "Bạn Mới", picture: "https://google.example/new.png"));
            this.created.Add(created.Id);

            Assert.Equal("Bạn Mới", created.DisplayName);
            Assert.Equal("https://google.example/new.png", created.AvatarUrl);
            Assert.True(created.EmailVerified);
        }
        finally
        {
            Cleanup();
        }
    }

    private void Cleanup()
    {
        db.ChangeTracker.Clear();
        db.OauthAccounts.RemoveRange(db.OauthAccounts.Where(a => created.Contains(a.UserId)));
        db.Users.RemoveRange(db.Users.Where(u => created.Contains(u.Id)));
        db.SaveChanges();
        created.Clear();
    }

    public void Dispose()
    {
        if (created.Count > 0) Cleanup();
        db.Dispose();
        GC.SuppressFinalize(this);
    }
}
