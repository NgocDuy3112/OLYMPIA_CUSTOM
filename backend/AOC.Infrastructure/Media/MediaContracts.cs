using AOC.Domain.Contracts;

namespace AOC.Infrastructure.Media;

public sealed record MediaAttachment(string Filename, string? ContentType, byte[] Content);

public sealed record StoredMedia(string Url, MediaKind Type);

/// <summary>
/// What an avatar upload leaves behind: the public URL written to the row, and the object key
/// that lets a later upload (or a delete) remove the previous file from the bucket.
/// </summary>
public sealed record StoredAvatar(string Url, string Key);
