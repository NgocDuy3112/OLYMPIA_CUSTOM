using System.Text.Json;
using AOC.Api.Http;
using AOC.Api.Realtime;
using AOC.Api.Shared;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Live;

public static class LiveActionRun
{
    public static async Task<LiveRecord<JsonElement>> ApplyAsync(
        HttpContext http,
        LiveService service,
        MatchHubRegistry hub,
        AuditService audit,
        MatchEntity match,
        Guid actorId,
        Guid tournamentId,
        Guid matchId,
        int expectedVersion,
        LiveAction action)
    {
        LiveService.ActionApplied applied;
        try
        {
            await service.RequireControllerAsync(match, actorId);
            applied = await service.ApplyLiveActionAsync(
                tournamentId, matchId, expectedVersion, action, actorId);
        }
        catch (Exception ex) when (ex is ApiException or RuleError or VeDichRuleError)
        {
            try
            {
                await audit.AuditAsync(http, actorId, AuditTarget.Match(matchId.ToString()),
                    "console_error", ConsoleErrorDetails(ex, action));
            }
            catch (Exception auditFailure)
            {
                http.RequestServices.GetService<ILoggerFactory>()
                    ?.CreateLogger("AOC.Api.Modules.Live.LiveActionRun")
                    .LogError(auditFailure, "console_error audit write failed for match {MatchId}", matchId);
            }
            throw;
        }
        var next = applied.Record;

        await hub.PublishAsync(matchId.ToString());

        http.RequestServices.GetService<AOC.Api.Modules.Discord.IDiscordVoice>()
            ?.PostApply(matchId, next.RoundId, next, action);

        if (action.Describe(next.RoundId) is { } described)
            await audit.AuditAsync(http, actorId, AuditTarget.Match(matchId.ToString()),
                described.Action, described.Details);

        foreach (var change in applied.VerdictChanges)
            await audit.AuditAsync(http, actorId, AuditTarget.Match(matchId.ToString()),
                "answer_verdict_changed", change);

        return next;
    }

    private static object ConsoleErrorDetails(Exception ex, LiveAction action) => ex switch
    {
        ApiException api => new
        {
            code = api.Error, status = api.Status, message = api.Message, actionKind = action.Kind
        },
        RuleError rule => new
        {
            code = rule.Code, status = 409, message = rule.Message, actionKind = action.Kind
        },
        VeDichRuleError veDich => new
        {
            code = veDich.Code, status = 409, message = veDich.Message, actionKind = action.Kind
        },
        _ => throw new InvalidOperationException("console_error only logs refusals")
    };
}
