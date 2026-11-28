using Microsoft.AspNetCore.Http.Features;

namespace AOC.Api.Http;

/// <summary>
/// Per-request body ceilings for the upload routes. Two features needed the same three lines: lift
/// Kestrel's cap for this one request after the route has already refused an over-long
/// <c>Content-Length</c>, so a malformed client gets a 413 from our handler instead of a raw
/// server error. Promoted here so the two copies cannot drift.
/// </summary>
public static class RequestLimits
{
    /// <summary>
    /// Room for the multipart boundaries and part headers on top of the file ceiling itself.
    /// Kept byte-identical to the value both routes used before the promotion (64 KB).
    /// </summary>
    public const long FormOverheadBytes = 64 * 1024;

    /// <summary>Raises the maximum request body size for the current request, when still writable.</summary>
    public static void SetBodyLimit(HttpContext http, long bytes)
    {
        var feature = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (feature is { IsReadOnly: false }) feature.MaxRequestBodySize = bytes;
    }
}
