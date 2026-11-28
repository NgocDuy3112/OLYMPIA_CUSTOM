using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Http.Features;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Media;

namespace AOC.Api.Modules.Auth;

/// <summary>
/// POST /api/auth/avatar — multipart upload of the player's own avatar. The player is always the
/// session user (no id in the URL or the body), the file is validated and stored by
/// <see cref="AvatarService"/>, and the audit event is the same <c>player_updated</c> the profile
/// route writes, distinguished by <c>details.source = "self"</c> (design-review J5/J6).
/// </summary>
public static class AvatarRoutes
{
    /// <summary>Room for the multipart boundaries and part headers on top of the 2 MB file.</summary>
    private const long FormOverheadBytes = 64 * 1024;

    public static IEndpointRouteBuilder MapAvatarRoutes(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/auth/avatar", async (HttpContext http) =>
        {
            var user = await http.RequireAuthAsync(Surface.GAMEPLAY);

            // Refuse a body that cannot fit before reading it, then let the feature cap the read.
            AssertBodyFits((long?)http.Request.ContentLength);
            SetBodyLimit(http, MediaStorage.AvatarMaxBytes + FormOverheadBytes);

            if (!http.Request.HasFormContentType)
                throw new ApiException(400, "VALIDATION", "the upload must be a multipart file");

            var form = await http.Request.ReadFormAsync();
            var upload = form.Files.FirstOrDefault(file => file.FileName.Length > 0)
                ?? throw new ApiException(400, "VALIDATION", "the upload carries no file");

            byte[] content;
            await using (var buffer = new MemoryStream())
            {
                await upload.CopyToAsync(buffer);
                content = buffer.ToArray();
            }

            var avatars = ActivatorUtilities.CreateInstance<AvatarService>(http.RequestServices);
            var url = await avatars.ReplaceAsync(
                user.Id, new MediaAttachment(upload.FileName, upload.ContentType, content));

            var audit = http.RequestServices.GetRequiredService<AuditService>();
            await audit.AuditAsync(http, AuditTarget.User(user.Id), "player_updated",
                new PlayerUpdatedAudit(user.Id, user.DisplayName, "self", ["avatarUrl"]));

            return Results.Json(new { avatarUrl = url }, JsonApi.Options);
        }).RequireRateLimiting("strict10");

        return app;
    }

    private static void AssertBodyFits(long? contentLength)
    {
        if (contentLength is not { } length) return;
        if (length > MediaStorage.AvatarMaxBytes + FormOverheadBytes)
            throw new ApiException(413, "PAYLOAD_TOO_LARGE", "the avatar may be at most 2 MB");
    }

    private static void SetBodyLimit(HttpContext http, long bytes)
    {
        var feature = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (feature is { IsReadOnly: false }) feature.MaxRequestBodySize = bytes;
    }

    /// <summary>Same action name as the Players desk, distinguished by <c>source</c>.</summary>
    private sealed record PlayerUpdatedAudit(
        Guid PlayerId, string DisplayName, string Source, IReadOnlyList<string> Fields);
}
