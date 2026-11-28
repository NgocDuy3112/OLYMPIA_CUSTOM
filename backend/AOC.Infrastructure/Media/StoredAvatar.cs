namespace AOC.Infrastructure.Media;

/// <summary>
/// What an avatar upload leaves behind: the public URL written to the row, and the object key
/// that lets a later upload (or a delete) remove the previous file from the bucket.
/// </summary>
public sealed record StoredAvatar(string Url, string Key);
