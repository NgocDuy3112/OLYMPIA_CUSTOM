using Amazon.S3;
using Amazon.S3.Model;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Configuration;

namespace AOC.Infrastructure.Media;

public static class MediaStorage
{
    private static readonly Dictionary<string, MediaKind> KindByExtension = new(StringComparer.OrdinalIgnoreCase)
    {
        ["png"] = MediaKind.image, ["jpg"] = MediaKind.image, ["jpeg"] = MediaKind.image,
        ["gif"] = MediaKind.image, ["webp"] = MediaKind.image, ["bmp"] = MediaKind.image,
        ["svg"] = MediaKind.image, ["heic"] = MediaKind.image,
        ["mp3"] = MediaKind.audio, ["wav"] = MediaKind.audio, ["ogg"] = MediaKind.audio,
        ["m4a"] = MediaKind.audio, ["aac"] = MediaKind.audio, ["flac"] = MediaKind.audio,
        ["opus"] = MediaKind.audio,
        ["mp4"] = MediaKind.video, ["webm"] = MediaKind.video, ["mov"] = MediaKind.video,
        ["mkv"] = MediaKind.video, ["avi"] = MediaKind.video, ["m4v"] = MediaKind.video
    };

    private static readonly Dictionary<string, string> ContentTypeByExtension = new(StringComparer.OrdinalIgnoreCase)
    {
        ["png"] = "image/png", ["jpg"] = "image/jpeg", ["jpeg"] = "image/jpeg",
        ["gif"] = "image/gif", ["webp"] = "image/webp", ["bmp"] = "image/bmp",
        ["svg"] = "image/svg+xml", ["heic"] = "image/heic",
        ["mp3"] = "audio/mpeg", ["wav"] = "audio/wav", ["ogg"] = "audio/ogg",
        ["m4a"] = "audio/mp4", ["aac"] = "audio/aac", ["flac"] = "audio/flac",
        ["opus"] = "audio/opus",
        ["mp4"] = "video/mp4", ["webm"] = "video/webm", ["mov"] = "video/quicktime",
        ["mkv"] = "video/x-matroska", ["avi"] = "video/x-msvideo", ["m4v"] = "video/x-m4v"
    };

    public static string Basename(string value)
    {
        var parts = value.Split(new[] { '\\', '/' }, StringSplitOptions.RemoveEmptyEntries);
        return parts.Length > 0 ? parts[^1] : value;
    }

    public static string ExtensionOf(string filename)
    {
        var name = Basename(filename);
        var dot = name.LastIndexOf('.');
        return dot > 0 ? name[(dot + 1)..].ToLowerInvariant() : "";
    }

    public static MediaKind? KindFor(string filename, string? contentType)
    {
        if (KindByExtension.TryGetValue(ExtensionOf(filename), out var fromExtension))
            return fromExtension;

        var prefix = (contentType ?? "").Split('/')[0];
        return prefix switch
        {
            "image" => MediaKind.image,
            "audio" => MediaKind.audio,
            "video" => MediaKind.video,
            _ => null
        };
    }

    public static string ContentTypeFor(string filename, string? declared)
    {
        if (!string.IsNullOrEmpty(declared)) return declared;
        return ContentTypeByExtension.TryGetValue(ExtensionOf(filename), out var ct)
            ? ct
            : "application/octet-stream";
    }

    public static MediaAttachment? FindAttachment(IEnumerable<MediaAttachment> attachments, string reference)
    {
        var wanted = Basename(reference).ToLowerInvariant();
        return attachments.FirstOrDefault(f => Basename(f.Filename).ToLowerInvariant() == wanted);
    }

    public static bool MediaStorageConfigured() => AppConfig.Instance.S3.Configured;

    /// <summary>Can a Store call succeed right now? True in production with S3 configured, and
    /// true under the test seam, which needs no bucket.</summary>
    public static bool MediaStorageReady() => ObjectStore is not null || MediaStorageConfigured();

    /// <summary>
    /// Test seam for the object store: when set, every <c>Store*</c> call hands the composed key
    /// and the bytes here instead of opening an S3 client. Production never sets it; it exists
    /// so the upload routes can be exercised without a network hop (mirrors how the repo tests
    /// the rest of the auth surface against a real DB but a fake transport).
    /// </summary>
    public static Func<MediaAttachment, string, Task<StoredMedia>>? ObjectStore { get; set; }

    /// <summary>
    /// Test seam for deletions, the mirror of <see cref="ObjectStore"/>: production leaves it null
    /// and the real bucket answers; tests record the key (and may throw to prove fail-soft).
    /// </summary>
    public static Func<string, Task>? ObjectDelete { get; set; }

    /// <summary>Avatar ceiling — 2 MB, the number the settings page also enforces client-side.</summary>
    public const long AvatarMaxBytes = 2 * 1024 * 1024;

    public static string? Presign(string key, TimeSpan? lifetime = null)
    {
        var s3 = AppConfig.Instance.S3;
        if (!s3.Configured) return null;

        return S3().GetPreSignedURL(new GetPreSignedUrlRequest
        {
            BucketName = s3.Bucket!,
            Key = key,
            Verb = HttpVerb.GET,
            Expires = DateTime.UtcNow.Add(lifetime ?? TimeSpan.FromMinutes(10))
        });
    }

    private static AmazonS3Client? _client;

    private static AmazonS3Client S3()
    {
        if (_client is null)
        {
            var s3 = AppConfig.Instance.S3;
            var config = new AmazonS3Config
            {
                RegionEndpoint = Amazon.RegionEndpoint.GetBySystemName(s3.Region),
                ForcePathStyle = s3.Endpoint is not null,
                RequestChecksumCalculation = Amazon.Runtime.RequestChecksumCalculation.WHEN_REQUIRED
            };
            if (s3.Endpoint is not null)
                config.ServiceURL = s3.Endpoint;
            _client = new AmazonS3Client(s3.AccessKeyId, s3.SecretAccessKey, config);
        }
        return _client;
    }

    private static string SafeName(string filename)
    {
        var name = Basename(filename);
        var cleaned = new string(name.Select(c => char.IsLetterOrDigit(c) || c is '_' or '.' or '-' ? c : '_').ToArray());
        var sliced = cleaned.Length > 100 ? cleaned[^100..] : cleaned;
        return string.IsNullOrEmpty(sliced) ? "file" : sliced;
    }

    private static string PublicUrl(string key)
    {
        var s3 = AppConfig.Instance.S3;
        var baseUri = (s3.Endpoint ?? $"https://s3.{s3.Region}.amazonaws.com").TrimEnd('/');
        return $"{baseUri}/{s3.Bucket}/{key}";
    }

    public static async Task<StoredMedia> StoreMediaAsync(MediaAttachment file)
        => await PutAsync(file, $"media/{Guid.NewGuid()}/{SafeName(file.Filename)}");

    /// <summary>
    /// One avatar per user, written under a key that says whose it is: <c>avatars/{userId}/{guid}.{ext}</c>.
    /// The original filename is deliberately dropped (no user text in the key) and the content
    /// type is re-derived from the extension — a client that declares <c>text/html</c> next to a
    /// <c>.png</c> name must not get an HTML object served off the bucket origin.
    /// </summary>
    public static async Task<StoredAvatar> StoreAvatarAsync(MediaAttachment file, Guid userId)
    {
        var extension = ExtensionOf(file.Filename);
        var key = $"avatars/{userId}/{Guid.NewGuid():N}.{extension}";
        var stored = await PutAsync(file with { ContentType = ContentTypeFor(file.Filename, null) }, key);
        return new StoredAvatar(stored.Url, key);
    }

    /// <summary>
    /// Best-effort delete of one object we wrote. Called after the row has been saved, so a
    /// bucket hiccup must never fail the user-facing action: log and move on. S3 answers 204
    /// for a key that is already gone, which is exactly what we want on a retry.
    /// </summary>
    /// <summary>
    /// One object as a listing shows it: the key, when it was last written, and its size. The
    /// health probe reads the <c>backups/</c> prefix through this to answer "is the nightly dump
    /// still landing?" without opening a single file.
    /// </summary>
    public sealed record StoredObjectInfo(string Key, DateTime LastModifiedUtc, long Size);

    /// <summary>Test seam for listings, the mirror of <see cref="ObjectStore"/> and <see cref="ObjectDelete"/>.</summary>
    public static Func<string, int, Task<List<StoredObjectInfo>>>? ObjectList { get; set; }

    /// <summary>Test seam for reading one object back, the mirror of <see cref="ObjectList"/>.</summary>
    public static Func<string, Task<string?>>? ObjectRead { get; set; }

    /// <summary>
    /// One object as text, or null when the key is not there. Used by the health probe to read
    /// the backup job's small <c>backups/last_run.json</c> marker.
    /// </summary>
    public static async Task<string?> ReadTextAsync(string key, CancellationToken token = default)
    {
        if (ObjectRead is not null) return await ObjectRead(key);

        var s3 = AppConfig.Instance.S3;
        if (!s3.Configured) return null;

        try
        {
            using var response = await S3().GetObjectAsync(new GetObjectRequest
            {
                BucketName = s3.Bucket!,
                Key = key
            }, token);
            using var reader = new StreamReader(response.ResponseStream);
            return await reader.ReadToEndAsync(token);
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public static async Task<List<StoredObjectInfo>> ListAsync(string prefix, int max = 1000,
        CancellationToken token = default)
    {
        if (ObjectList is not null) return await ObjectList(prefix, max);

        var s3 = AppConfig.Instance.S3;
        if (!s3.Configured)
            throw new InvalidOperationException(
                "media storage is not configured (S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)");

        var response = await S3().ListObjectsV2Async(new ListObjectsV2Request
        {
            BucketName = s3.Bucket!,
            Prefix = prefix,
            MaxKeys = max
        }, token);

        return response.S3Objects
            .Select(o => new StoredObjectInfo(
                o.Key, (o.LastModified ?? DateTime.MinValue).ToUniversalTime(), o.Size ?? 0))
            .ToList();
    }

    public static async Task DeleteObjectAsync(string key)
    {
        if (ObjectDelete is not null)
        {
            await ObjectDelete(key);
            return;
        }

        var s3 = AppConfig.Instance.S3;
        if (!s3.Configured) return;

        await S3().DeleteObjectAsync(new DeleteObjectRequest
        {
            BucketName = s3.Bucket!,
            Key = key
        });
    }

    private static async Task<StoredMedia> PutAsync(MediaAttachment file, string key)
    {
        var type = KindFor(file.Filename, file.ContentType)
            ?? throw new InvalidOperationException(
                $"\"{file.Filename}\" names no media type — expected an image/audio/video extension or MIME type");

        if (ObjectStore is not null) return await ObjectStore(file, key);

        var s3 = AppConfig.Instance.S3;
        if (!s3.Configured)
            throw new InvalidOperationException(
                "media storage is not configured (S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY)");

        var request = new PutObjectRequest
        {
            BucketName = s3.Bucket,
            Key = key,
            InputStream = new MemoryStream(file.Content),
            ContentType = file.ContentType,
            UseChunkEncoding = false
        };
        await S3().PutObjectAsync(request);

        return new StoredMedia(PublicUrl(key), type);
    }
}
