using Microsoft.EntityFrameworkCore;
using Livekit.Server.Sdk.Dotnet;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Infrastructure.Media;

namespace AOC.Api.Modules.Ops;

public sealed record PreflightCheck(string Key, bool Ok, bool Required, string Detail);

public sealed record PreflightSeat(
    Guid UserId,
    string Name,
    bool Connected,
    bool Camera,
    bool Mic,
    bool DiscordLinked,
    bool VoiceReportedOn,
    DateTime? LastEventAt);

public sealed record PreflightReport(
    bool Ok, DateTime At, List<PreflightCheck> Checks, List<PreflightSeat> Seats);

/// <summary>What the LiveKit room says about one participant, reduced to the two tracks the
/// pre-flight page asks about.</summary>
public sealed record PreflightParticipant(string Identity, bool Camera, bool Mic);

/// <summary>
/// The ten-minute check before a match goes on air: are the dependencies up, and has every
/// seated device actually joined the room with its camera and microphone publishing? The room
/// is read through LiveKit's own API rather than guessed from the live row, because a device
/// that never joined looks exactly like one that joined silently unless someone asks the SFU.
/// </summary>
public sealed class PreflightService(AOCDbContext db)
{
    private static readonly TimeSpan StepTimeout = TimeSpan.FromSeconds(4);

    /// <summary>Test seam for the LiveKit participant listing, mirroring the storage seams.</summary>
    public static Func<string, CancellationToken, Task<List<PreflightParticipant>>>? RoomParticipants { get; set; }

    public async Task<PreflightReport> CheckAsync(Guid matchId, CancellationToken token)
    {
        var checks = new List<PreflightCheck>();
        var match = await db.Matches.AsNoTracking().FirstOrDefaultAsync(m => m.Id == matchId, token);
        if (match is null) throw new InvalidOperationException($"match {matchId} not found");

        List<PreflightParticipant>? participants = null;
        var storageTask = StorageAsync(token);
        var livekitTask = LivekitAsync(matchId, token, list => participants = list);
        await Task.WhenAll(storageTask, livekitTask);

        checks.Add(new PreflightCheck("database", true, true, "connected"));
        checks.Add(await storageTask);
        checks.Add(await livekitTask);

        var discordConfigured = AppConfig.Instance.DiscordBot.Configured;
        checks.Add(new PreflightCheck("discord", discordConfigured, false,
            discordConfigured ? "bot configured" : "bot not configured"));

        var questionCount = match.QuestionsList.Count;
        checks.Add(new PreflightCheck("questions", questionCount > 0, true, $"{questionCount} assembled"));

        var seats = await SeatsAsync(match, participants, token);
        var joined = seats.Count(s => s.Connected);
        var ready = seats.Count(s => s.Connected && s.Camera && s.Mic);
        checks.Add(new PreflightCheck("seats", seats.Count > 0 && ready == seats.Count, false,
            $"{ready}/{seats.Count} seat(s) joined with camera and microphone ({joined} connected)"));

        var ok = checks.Where(c => c.Required).All(c => c.Ok);
        return new PreflightReport(ok, DateTime.UtcNow, checks, seats);
    }

    private static async Task<PreflightCheck> StorageAsync(CancellationToken token)
    {
        if (!MediaStorage.MediaStorageConfigured() && MediaStorage.ObjectList is null)
            return new PreflightCheck("storage", false, true, "not configured (S3_BUCKET)");

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(StepTimeout);
            await MediaStorage.ListAsync("media/", 1, timeout.Token);
            return new PreflightCheck("storage", true, true, "bucket reachable");
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !token.IsCancellationRequested)
        {
            return new PreflightCheck("storage", false, true, Short(ex));
        }
    }

    private static async Task<PreflightCheck> LivekitAsync(
        Guid matchId, CancellationToken token, Action<List<PreflightParticipant>> onList)
    {
        var livekit = AppConfig.Instance.Livekit;
        if (!livekit.Configured && RoomParticipants is null)
            return new PreflightCheck("livekit", false, true, "not configured");

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(StepTimeout);

            var list = RoomParticipants is not null
                ? await RoomParticipants(matchId.ToString(), timeout.Token).WaitAsync(timeout.Token)
                : await ListFromLivekitAsync(livekit, matchId, timeout.Token);
            onList(list);
            return new PreflightCheck("livekit", true, true, $"{list.Count} participant(s) in the room");
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !token.IsCancellationRequested)
        {
            return new PreflightCheck("livekit", false, true, Short(ex));
        }
    }

    private static async Task<List<PreflightParticipant>> ListFromLivekitAsync(
        LivekitOptions livekit, Guid matchId, CancellationToken token)
    {
        var client = LivekitRoom.Client(livekit);
        var response = await client.ListParticipants(
            new ListParticipantsRequest { Room = matchId.ToString() }).WaitAsync(token);
        return response.Participants
            .Select(p => new PreflightParticipant(
                p.Identity,
                p.Tracks.Any(t => t.Type == TrackType.Video && !t.Muted && t.Source == TrackSource.Camera),
                p.Tracks.Any(t => t.Type == TrackType.Audio && !t.Muted && t.Source == TrackSource.Microphone)))
            .ToList();
    }

    private async Task<List<PreflightSeat>> SeatsAsync(
        MatchEntity match, List<PreflightParticipant>? participants, CancellationToken token)
    {
        var seats = match.PlayersList.Where(s => s.Kind == "user").ToList();
        var userIds = seats
            .Select(s => Guid.TryParse(s.UserId, out var id) ? id : (Guid?)null)
            .Where(id => id is not null)
            .Select(id => id!.Value)
            .ToList();
        if (userIds.Count == 0) return [];

        var users = await db.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.DisplayName, u.DiscordId })
            .ToListAsync(token);
        var voiceRows = await db.MatchVoices.AsNoTracking()
            .Where(v => v.MatchId == match.Id && userIds.Contains(v.UserId))
            .Select(v => new { v.UserId, v.MicOn })
            .ToListAsync(token);
        var lastEvents = await db.MatchPlayerEvents.AsNoTracking()
            .Where(e => e.MatchId == match.Id && userIds.Contains(e.UserId))
            .GroupBy(e => e.UserId)
            .Select(g => new { UserId = g.Key, At = g.Max(e => e.At) })
            .ToListAsync(token);

        var byIdentity = (participants ?? [])
            .GroupBy(p => p.Identity, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        var voiceByUser = voiceRows.ToDictionary(v => v.UserId, v => v.MicOn);
        var eventByUser = lastEvents.ToDictionary(e => e.UserId, e => (DateTime?)e.At);

        var rows = new List<PreflightSeat>();
        foreach (var id in userIds)
        {
            var user = users.FirstOrDefault(u => u.Id == id);
            byIdentity.TryGetValue(id.ToString(), out var participant);
            rows.Add(new PreflightSeat(
                id,
                user?.DisplayName ?? id.ToString(),
                participant is not null,
                participant?.Camera ?? false,
                participant?.Mic ?? false,
                !string.IsNullOrEmpty(user?.DiscordId),
                voiceByUser.GetValueOrDefault(id),
                eventByUser.GetValueOrDefault(id)));
        }
        return rows;
    }

    private static string Short(Exception ex)
    {
        var text = (ex.InnerException?.Message ?? ex.Message).ReplaceLineEndings(" ").Trim();
        return text.Length <= 160 ? text : text[..157] + "…";
    }
}
