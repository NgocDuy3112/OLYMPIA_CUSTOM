using System.Text.Json;
using AOC.Domain.Gameplay.Turns;

namespace AOC.Api.Modules.Live;

public static class Protocol
{
    public const int Version = 1;

    public const int MaxClientMessageBytes = 64 * 1024;

    public const int UnauthenticatedCloseCode = 4401;
    public const int ForbiddenCloseCode = 4403;

    public static int? CloseCodeFor(int status) => status switch
    {
        401 => UnauthenticatedCloseCode,
        403 => ForbiddenCloseCode,
        _ => null
    };

    private static string NowIso() => DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ");

    private static Dictionary<string, object?> Envelope(string type, string? requestId, object data, int? closeCode = null)
    {
        Dictionary<string, object?> envelope = new()
        {
            ["v"] = Version,
            ["type"] = type,
            ["at"] = NowIso(),
            ["requestId"] = requestId,
            ["data"] = data
        };
        if (closeCode is not null) envelope["code"] = closeCode;
        return envelope;
    }

    public static Dictionary<string, object?> View(object view, string? requestId = null)
        => Envelope("view", requestId, new Dictionary<string, object?> { ["view"] = view });

    public static Dictionary<string, object?> Console(object view)
        => Envelope("console", null, new Dictionary<string, object?> { ["view"] = view });

    public static Dictionary<string, object?> Ack(string forType, object? result, string? requestId = null)
        => Envelope("ack", requestId, new Dictionary<string, object?>
        {
            ["for"] = forType,
            ["result"] = result
        });

    public static Dictionary<string, object?> Error(
        string code, string message, string? requestId = null, int? closeCode = null)
        => Envelope("error", requestId, new Dictionary<string, object?>
        {
            ["code"] = code,
            ["message"] = message
        }, closeCode);

    public static Dictionary<string, object?> Sfx(string name, string url)
        => Envelope("sfx", null, new Dictionary<string, object?>
        {
            ["name"] = name,
            ["url"] = url
        });

    public static Dictionary<string, object?> Audit(object row)
        => Envelope("audit_event", null, new AuditFrame(row));

    public sealed record AuditFrame(object Event);

    public static Dictionary<string, object?> MatchLog(object entry)
        => Envelope("match_log", null, new MatchLogFrame(entry));

    public sealed record MatchLogFrame(object Entry);

    public static Dictionary<string, object?> PlayerAlert(object alert)
        => Envelope("player_alert", null, new PlayerAlertFrame(alert));

    public sealed record PlayerAlertFrame(object Alert);

    public static Dictionary<string, object?> SfxStop()
        => Envelope("sfx", null, new Dictionary<string, object?> { ["stop"] = true });

    public sealed record ClientMessage(string Type, string? RequestId, JsonElement Data, Guid? QuestionId);

    public static ClientMessage? ParseClientMessage(JsonElement raw)
    {
        if (raw.ValueKind != JsonValueKind.Object) return null;
        if (!raw.TryGetProperty("v", out var v) || v.ValueKind != JsonValueKind.Number || v.GetInt32() != Version)
            return null;
        if (!raw.TryGetProperty("type", out var typeEl) || typeEl.ValueKind != JsonValueKind.String)
            return null;
        var type = typeEl.GetString()!;
        if (type is not ("answer" or "keyword" or "buzz")) return null;

        string? requestId = null;
        if (raw.TryGetProperty("requestId", out var idEl) && idEl.ValueKind == JsonValueKind.String)
            requestId = idEl.GetString();

        if (!raw.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object)
            return null;

        Guid? questionId = null;
        if (data.TryGetProperty("questionId", out var questionEl))
        {
            if (questionEl.ValueKind != JsonValueKind.String) return null;
            if (!Guid.TryParse(questionEl.GetString(), out var parsed)) return null;
            questionId = parsed;
        }
        if (questionId is null && type is "answer" or "keyword") return null;

        return new ClientMessage(type, requestId, data.Clone(), questionId);
    }
}
