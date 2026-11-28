using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Media;

namespace AOC.Api.Modules.Auth;

/// <summary>
/// POST /api/auth/avatar — a player replaces their own avatar (design-player-settings §3.2c).
/// Only images the browser can show are taken, at most 2 MB, and the stored key names the user
/// (<c>avatars/{userId}/{guid}.{ext}</c>); the row keeps the public URL, the same shape Google
/// writes on a first sign-in. Uploading sets a non-null avatar, which is exactly the value the
/// Google sync fills only when it is empty — so a self-chosen avatar survives the next sign-in.
/// </summary>
public sealed class AvatarService(AOCDbContext db)
{
    /// <summary>
    /// What a browser may hand us, keyed by extension. No SVG: an SVG opened straight from the
    /// bucket origin runs its script. No GIF/BMP/HEIC either — bigger payloads for a 56 px
    /// avatar, and the client picker offers the same three types.
    /// </summary>
    private static readonly Dictionary<string, string> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        ["png"] = "image/png",
        ["jpg"] = "image/jpeg",
        ["jpeg"] = "image/jpeg",
        ["webp"] = "image/webp"
    };

    /// <summary>Replaces the avatar and answers with the URL now stored on the row.</summary>
    public async Task<string> ReplaceAsync(Guid userId, MediaAttachment file)
    {
        if (!MediaStorage.MediaStorageReady())
            throw new ApiException(400, "VALIDATION",
                "media storage is not configured (S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)");

        var extension = MediaStorage.ExtensionOf(file.Filename);
        var expectedContentType = Allowed.GetValueOrDefault(extension)
            ?? throw new ApiException(400, "VALIDATION",
                "the avatar must be a PNG, JPEG or WebP image",
                new[] { "png", "jpeg", "webp" });

        // The name and the declared type must agree — a .png that claims text/html is a
        // rejected upload, not a re-typed one.
        if (file.ContentType is { Length: > 0 } declared
            && !string.Equals(declared, expectedContentType, StringComparison.OrdinalIgnoreCase))
            throw new ApiException(400, "VALIDATION",
                $"\"{MediaStorage.Basename(file.Filename)}\" says {declared} but names a {extension} file");

        if (file.Content.Length == 0)
            throw new ApiException(400, "VALIDATION", "the avatar file is empty");

        if (file.Content.Length > MediaStorage.AvatarMaxBytes)
            throw new ApiException(413, "PAYLOAD_TOO_LARGE",
                "the avatar may be at most 2 MB",
                new[] { $"{file.Content.Length / (1024.0 * 1024):0.0} MB" });

        var stored = await MediaStorage.StoreAvatarAsync(
            new MediaAttachment(file.Filename, expectedContentType, file.Content), userId);

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId)
            ?? throw ApiException.NotFound("Account not found");
        user.AvatarUrl = stored.Url;
        user.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return stored.Url;
    }
}
