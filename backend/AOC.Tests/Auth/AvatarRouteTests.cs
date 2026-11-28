using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using AOC.Api.Http;
using AOC.Api.Modules.Auth;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Infrastructure.Media;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Auth;

/// <summary>
/// POST /api/auth/avatar — a player replacing their own avatar. The object store is faked
/// through <see cref="MediaStorage.ObjectStore"/> so the test never opens a socket: what is
/// under test is the key layout, the validation and the audit, not S3.
/// </summary>
public class AvatarRouteTests : IDisposable
{
    private const string Pattern = "/api/auth/avatar";
    private const string Boundary = "----avatartest";
    private const string UploadedUrl = "https://s3.test/aoc/avatars/u1/abc.png";

    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    private sealed record Seeded(WebApplication App, UserEntity Player);

    private readonly AOCDbContext db = AuthTestDb.OpenDb();
    private readonly List<Guid> created = [];

    private string? storedKey;
    private string? storedContentType;

    public AvatarRouteTests()
    {
        // Test seam, not production: no bucket, no network — the PUT is captured instead.
        MediaStorage.ObjectStore = (file, key) =>
        {
            storedKey = key;
            storedContentType = file.ContentType;
            return Task.FromResult(new StoredMedia(UploadedUrl, MediaKind.image));
        };
    }

    private async Task<UserEntity> CreatePlayerAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        var suffix = Guid.NewGuid().ToString("N")[..10];
        var now = DateTime.UtcNow;
        var user = new UserEntity
        {
            Id = Guid.NewGuid(),
            Role = UserRole.PLAYER,
            Username = $"avatar-{suffix}",
            Email = $"avatar-{suffix}@example.com",
            DisplayName = $"Avatar {suffix}",
            TokenVersion = 3,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        created.Add(user.Id);
        return user;
    }

    private async Task<Seeded> SeedAsync() => new(BuildApp(), await CreatePlayerAsync());

    private static RouteEndpoint EndpointOf(WebApplication app)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == Pattern);

    private static byte[] Multipart(string filename, string contentType, byte[] content, bool withFile = true)
    {
        using var buffer = new MemoryStream();
        void Write(string text)
        {
            var bytes = Encoding.UTF8.GetBytes(text);
            buffer.Write(bytes, 0, bytes.Length);
        }

        Write($"--{Boundary}\r\n");
        if (withFile)
        {
            Write($"Content-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n");
            Write($"Content-Type: {contentType}\r\n\r\n");
            buffer.Write(content, 0, content.Length);
            Write("\r\n");
        }
        else
        {
            Write("Content-Disposition: form-data; name=\"note\"\r\n\r\nno file\r\n");
        }
        Write($"--{Boundary}--\r\n");
        return buffer.ToArray();
    }

    private static DefaultHttpContext ContextFor(Seeded seeded, byte[] body, bool signedIn = true,
        int? tokenVersion = null, string? contentType = null)
    {
        var http = new DefaultHttpContext { RequestServices = seeded.App.Services };
        http.Request.Method = "POST";
        http.Request.Path = Pattern;
        http.Request.ContentType = contentType ?? $"multipart/form-data; boundary={Boundary}";
        http.Request.ContentLength = body.Length;
        http.Request.Body = new MemoryStream(body);
        http.Response.Body = new MemoryStream();
        if (signedIn)
        {
            var token = new SessionTokens().SignSession(Surface.GAMEPLAY,
                new SessionTokenPayload(seeded.Player.Id.ToString(), "PLAYER",
                    tokenVersion ?? seeded.Player.TokenVersion));
            http.Request.Headers.Cookie = $"{CookieNames.For(Surface.GAMEPLAY)}={token}";
        }
        return http;
    }

    private static async Task<(int Status, JsonElement Body)> SendAsync(
        Seeded seeded, byte[] body, bool signedIn = true, int? tokenVersion = null)
    {
        var http = ContextFor(seeded, body, signedIn, tokenVersion);
        await EndpointOf(seeded.App).RequestDelegate!(http);
        http.Response.Body.Position = 0;
        using var document = await JsonDocument.ParseAsync(http.Response.Body);
        return (http.Response.StatusCode, document.RootElement.Clone());
    }

    private async Task<UserEntity> ReloadAsync(Guid userId)
    {
        db.ChangeTracker.Clear();
        return await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
    }

    /// <summary>A size nobody will ever upload on purpose, without allocating it.</summary>
    private static byte[] TooBig() => new byte[MediaStorage.AvatarMaxBytes + 1];

    [DbFact]
    public async Task Upload_stores_the_avatar_under_the_users_own_prefix_and_returns_its_url()
    {
        var seeded = await SeedAsync();
        try
        {
            var (status, body) = await SendAsync(seeded, Multipart("me.png", "image/png", Png));

            Assert.Equal(200, status);
            Assert.Equal(UploadedUrl, body.GetProperty("avatarUrl").GetString());

            Assert.NotNull(storedKey);
            Assert.StartsWith($"avatars/{seeded.Player.Id}/", storedKey);
            Assert.EndsWith(".png", storedKey);
            Assert.Equal("image/png", storedContentType);

            var stored = await ReloadAsync(seeded.Player.Id);
            Assert.Equal(UploadedUrl, stored.AvatarUrl);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Upload_writes_one_player_updated_audit_event_tagged_self()
    {
        var seeded = await SeedAsync();
        try
        {
            await SendAsync(seeded, Multipart("me.png", "image/png", Png));

            db.ChangeTracker.Clear();
            var events = await db.AuditEvents.AsNoTracking()
                .Where(e => e.TargetId == seeded.Player.Id && e.Action == "player_updated")
                .ToListAsync();

            var wrote = Assert.Single(events);
            Assert.Equal(seeded.Player.Id, wrote.ActorId);
            var details = wrote.Details!.Value;
            Assert.Equal("self", details.GetProperty("source").GetString());
            Assert.Equal(["avatarUrl"], details.GetProperty("fields").EnumerateArray()
                .Select(field => field.GetString()).ToArray());
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [Theory]
    [InlineData("me.svg", "image/svg+xml")]
    [InlineData("me.gif", "image/gif")]
    [InlineData("me.txt", "text/plain")]
    [InlineData("me.png", "text/html")]
    public async Task Upload_refuses_anything_that_is_not_a_png_jpeg_or_webp(string name, string type)
    {
        var seeded = await SeedAsync();
        try
        {
            var refused = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, Multipart(name, type, Png)));

            Assert.Equal(400, refused.Status);
            Assert.Equal("VALIDATION", refused.Error);
            Assert.Null(storedKey);
            Assert.Null((await ReloadAsync(seeded.Player.Id)).AvatarUrl);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Upload_refuses_a_file_over_two_megabytes()
    {
        var seeded = await SeedAsync();
        try
        {
            var refused = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, Multipart("big.png", "image/png", TooBig())));

            Assert.Equal(413, refused.Status);
            Assert.Equal("PAYLOAD_TOO_LARGE", refused.Error);
            Assert.Null(storedKey);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Upload_refuses_a_multipart_body_that_carries_no_file()
    {
        var seeded = await SeedAsync();
        try
        {
            var refused = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, Multipart("", "", [], withFile: false)));

            Assert.Equal(400, refused.Status);
            Assert.Equal("VALIDATION", refused.Error);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    [DbFact]
    public async Task Upload_requires_a_gameplay_session()
    {
        var seeded = await SeedAsync();
        try
        {
            var anonymous = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, Multipart("me.png", "image/png", Png), signedIn: false));
            Assert.Equal(401, anonymous.Status);

            var revoked = await Assert.ThrowsAsync<ApiException>(() =>
                SendAsync(seeded, Multipart("me.png", "image/png", Png),
                    tokenVersion: seeded.Player.TokenVersion + 1));
            Assert.Equal(401, revoked.Status);
            Assert.Null(storedKey);
        }
        finally
        {
            await seeded.App.DisposeAsync();
        }
    }

    private WebApplication BuildApp()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddScoped<AOC.Infrastructure.Audit.AuditService>();

        var app = builder.Build();
        app.MapAvatarRoutes();
        return app;
    }

    public void Dispose()
    {
        MediaStorage.ObjectStore = null;
        if (created.Count > 0)
        {
            db.ChangeTracker.Clear();
            db.AuditEvents.RemoveRange(db.AuditEvents.Where(e => e.ActorId != null
                && created.Contains(e.ActorId.Value)));
            db.Users.RemoveRange(db.Users.Where(u => created.Contains(u.Id)));
            db.SaveChanges();
        }
        db.Dispose();
        GC.SuppressFinalize(this);
    }
}
