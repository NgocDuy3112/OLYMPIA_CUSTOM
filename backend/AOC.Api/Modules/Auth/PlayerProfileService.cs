using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Infrastructure.Data;

namespace AOC.Api.Modules.Auth;

/// <summary>
/// The write half of self-service profile editing (PATCH /api/auth/profile): a player may
/// rename themselves and set their own Discord id. Email is deliberately not patchable —
/// it is the login identifier and the key Google links accounts by, so a self-change without
/// verification is an account-takeover path (docs/design-player-settings.md §3.1).
/// </summary>
public sealed class PlayerProfileService(AOCDbContext db)
{
    public sealed record Applied(
        Guid UserId,
        string DisplayName,
        string? DiscordId,
        IReadOnlyList<string> Fields);

    public async Task<Applied> ApplyAsync(Guid userId, JsonElement body)
    {
        if (body.EnumerateObject().Count() == 0)
            throw ApiException.BadRequest("body must have at least 1 properties");

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId)
            ?? throw ApiException.NotFound("Account not found");

        var fields = new List<string>();

        if (body.TryGetProperty("displayName", out var nameEl))
        {
            if (nameEl.ValueKind != JsonValueKind.String)
                throw ApiException.BadRequest("/displayName: Expected string");
            var name = nameEl.GetString()!.Trim();
            if (name.Length < PlayerProfileRules.DisplayNameMin)
                throw ApiException.BadRequest(
                    $"/displayName: String must have at least {PlayerProfileRules.DisplayNameMin} characters");
            if (name.Length > PlayerProfileRules.DisplayNameMax)
                throw ApiException.BadRequest(
                    $"/displayName: String must have at most {PlayerProfileRules.DisplayNameMax} characters");
            user.DisplayName = name;
            fields.Add("displayName");
        }

        if (body.TryGetProperty("discordId", out var discordEl))
        {
            var discord = DiscordOf(discordEl);
            if (discord is not null && discord != user.DiscordId)
            {
                var owner = await db.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u => u.DiscordId == discord && u.Id != userId);
                if (owner is not null)
                    throw ApiException.Conflict("Discord ID này đã thuộc về người khác.");
            }
            user.DiscordId = discord;
            fields.Add("discordId");
        }

        if (fields.Count == 0)
            throw ApiException.BadRequest("body must have at least 1 properties");

        user.UpdatedAt = DateTime.UtcNow;
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException { SqlState: "23505" })
        {
            // Only display_name (not unique) and discord_id are written here, so the sole
            // unique index this save can trip is the Discord one — a racing claimant.
            throw ApiException.Conflict("Discord ID này đã thuộc về người khác.");
        }

        return new Applied(user.Id, user.DisplayName, user.DiscordId, fields);
    }

    private static string? DiscordOf(JsonElement raw)
    {
        if (raw.ValueKind == JsonValueKind.Null) return null;
        if (raw.ValueKind != JsonValueKind.String)
            throw ApiException.BadRequest("/discordId: Expected string");
        var discord = PlayerProfileRules.NormalizeDiscordId(raw.GetString());
        if (discord is not null && !PlayerProfileRules.DiscordIdPattern.IsMatch(discord))
            throw ApiException.BadRequest("/discordId: String does not match pattern");
        return discord;
    }
}
