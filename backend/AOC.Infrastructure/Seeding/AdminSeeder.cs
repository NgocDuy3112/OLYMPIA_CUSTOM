using Microsoft.EntityFrameworkCore;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Infrastructure.Seeding;

public static class AdminSeeder
{
    /// <summary>
    /// The password floor comes from the caller: `PlayerProfileRules` lives in `AOC.Api`, one layer
    /// up, and this project must not reach into it. <c>Program.cs</c> passes
    /// <c>PlayerProfileRules.PasswordMin(Surface.PORTAL)</c>, so the seed admin and an invited
    /// operator share exactly one number.
    /// </summary>
    public static async Task<int> RunAsync(string connectionString, int minPasswordLength)
    {
        var config = AppConfig.Instance;
        var password = config.SeedAdminPassword
            ?? throw new InvalidOperationException("Missing required environment variable: SEED_ADMIN_PASSWORD");
        if (password.Length < minPasswordLength)
            throw new InvalidOperationException(
                $"SEED_ADMIN_PASSWORD must be at least {minPasswordLength} characters");
        var username = config.SeedAdminUsername
            ?? throw new InvalidOperationException("Missing required environment variable: SEED_ADMIN_USERNAME");

        var options = new DbContextOptionsBuilder<AOCDbContext>()
            .Configure<AOCDbContext>(connectionString)
            .Options;
        await using var db = new AOCDbContext(options);

        var existing = await db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Username == username);
        if (existing is not null)
        {
            if (existing.Role != UserRole.ADMIN)
                throw new InvalidOperationException(
                    $"Username \"{username}\" is taken by a {existing.Role}; pick another via SEED_ADMIN_USERNAME");
            Console.WriteLine($"Admin \"{username}\" already exists — nothing to do.");
            return 0;
        }

        db.Users.Add(new UserEntity
        {
            Role = UserRole.ADMIN,
            Username = username,
            DisplayName = username,
            PasswordHash = await PasswordHasher.HashAsync(password)
        });
        await db.SaveChangesAsync();

        Console.WriteLine($"Admin \"{username}\" created.");
        Console.WriteLine("TOTP enrollment happens on first login.");
        return 0;
    }
}
