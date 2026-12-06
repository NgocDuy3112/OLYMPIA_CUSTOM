using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Http;
using AOC.Api.Modules.Matches;
using AOC.Api.Realtime;
using AOC.Api.Shared;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Live;

public sealed partial class LiveService
{
    public sealed record ScoreBoard(List<ScoreRow> Rows, IReadOnlyDictionary<string, int>? TieBreak);

    public async Task<ScoreBoard> ScoreTableAsync(MatchEntity match, LiveReader.LiveSnapshot? live)
    {
        var userIds = match.PlayersList
            .Where(seat => seat.Kind == "user")
            .Select(seat => seat.UserId)
            .ToList();

        var sums = await reader.SumPointsByPlayerAsync(match.Id);
        var adjustments = await reader.SumAdjustmentsByPlayerAsync(match.Id);

        var guids = userIds.Select(StoredId.Player).ToList();
        var names = await db.Users.AsNoTracking()
            .Where(u => guids.Contains(u.Id))
            .Select(u => new { u.Id, u.DisplayName })
            .ToDictionaryAsync(u => u.Id.ToString(), u => u.DisplayName);

        // A seat whose account is gone has nothing to score and nothing to correct: erasing
        // a contestant cascades their rows away but a played match keeps the seat, so it is
        // a ghost the desk could still click.
        var rows = userIds
            .Where(id => names.ContainsKey(id))
            .Select(id => new ScoreRow(
                id,
                names[id],
                sums.GetValueOrDefault(id) + adjustments.GetValueOrDefault(id)))
            .ToList();
        return new ScoreBoard(rows, live?.TieBreak?.Correct);
    }

    private async Task<List<object>> AnswerRowsOfAsync(MatchEntity match, string roundId, HashSet<string> activeIds)
    {
        var questionIds = new List<Guid>();
        foreach (var question in match.QuestionsList
                     .Where(q => q.RoundId == roundId && activeIds.Contains(q.Id))
                     .OrderBy(q => q.Position))
        {
            if (Guid.TryParse(question.Id, out var parsed)) questionIds.Add(parsed);
        }
        if (questionIds.Count == 0) return [];

        var stored = await reader.ReadQuestionAnswersAsync(match.Id, questionIds.ToArray());
        var byQuestion = stored.ToLookup(row => row.QuestionId);
        var rows = new List<object>();
        foreach (var questionId in questionIds)
        {
            foreach (var row in byQuestion[questionId])
            {
                rows.Add(new
                {
                    questionId = row.QuestionId,
                    userId = row.UserId,
                    value = row.Value,
                    verdict = row.Verdict,
                    pointsAwarded = row.PointsAwarded,
                    submittedAt = row.SubmittedAt,
                    answeredMs = row.AnsweredMs
                });
            }
        }
        return rows;
    }

    /// <summary>
    /// What each seat already holds on each question of the match — verdict and points, no
    /// answer text. The regrade form corrects the record of an earlier round, and the console's
    /// `answers` stay limited to the questions being asked right now.
    /// </summary>
    private async Task<List<object>> QuestionMarksOfAsync(MatchEntity match)
    {
        var questionIds = new List<Guid>();
        foreach (var question in match.QuestionsList)
        {
            if (Guid.TryParse(question.Id, out var parsed)) questionIds.Add(parsed);
        }
        if (questionIds.Count == 0) return [];

        var stored = await db.Answers.AsNoTracking()
            .Where(a => a.MatchId == match.Id && questionIds.Contains(a.QuestionId))
            .Select(a => new { a.QuestionId, a.UserId, a.Verdict, a.PointsAwarded, a.SubmittedAt })
            .OrderBy(a => a.SubmittedAt)
            .ToListAsync();

        return stored.Select(a => (object)new
        {
            questionId = a.QuestionId,
            userId = a.UserId,
            verdict = a.Verdict,
            pointsAwarded = a.PointsAwarded
        }).ToList();
    }

    private static HashSet<string> ActiveQuestionIds(Dictionary<string, object?> projection, object? roundState)
    {
        var ids = new HashSet<string>();
        if (projection.TryGetValue("open", out var openValue) && openValue is List<object?> open)
        {
            foreach (var entry in open)
            {
                if (entry is Dictionary<string, object?> fields
                    && fields.TryGetValue("questionId", out var questionId)
                    && questionId is string id)
                    ids.Add(id);
            }
        }
        if (projection.TryGetValue("oral", out var oralValue) && oralValue is Dictionary<string, object?> oral
            && oral.TryGetValue("questionId", out var oralId) && oralId is string oralQuestionId)
            ids.Add(oralQuestionId);
        if (roundState is not null && LiveView.RevealedIdOf(roundState) is { } revealed)
            ids.Add(revealed);
        return ids;
    }

    private static HashSet<string> AnswerQuestionIds(HashSet<string> activeIds, string roundId, List<MatchQuestion> questions)
    {
        var ids = new HashSet<string>(activeIds);
        if (roundId == "giai-ma")
        {
            var keyword = questions.FirstOrDefault(q => q.Kind == QuestionKind.KEYWORD);
            if (keyword is not null) ids.Add(keyword.Id);
        }
        return ids;
    }

    private static List<MatchQuestion> ConsoleQuestions(List<MatchQuestion> questions, HashSet<string> activeIds)
    {
        if (activeIds.Count == 0) return LiveFacts.PublicQuestions(questions);
        var byId = questions.ToDictionary(q => q.Id);
        return LiveFacts.PublicQuestions(questions)
            .Select(safe => activeIds.Contains(safe.Id) ? byId[safe.Id] : safe)
            .ToList();
    }

    public sealed record ConsoleView(
        int Version,
        string RoundId,
        JsonElement State,
        List<MatchQuestion> Questions,
        Dictionary<string, object?> Projection,
        bool RoundEnded,
        List<string> Connected,
        Dictionary<string, object?>? Console,
        MatchController? Controller);

    private async Task<List<RevealedAnswerRow>?> RevealedAnswersAsync(Guid matchId, object state)
    {
        var questionIdText = LiveView.RevealedIdOf(state);
        if (questionIdText is null) return null;
        if (!Guid.TryParse(questionIdText, out var questionId)) return null;
        return await reader.ReadRevealedAnswersAsync(matchId, questionId);
    }

    public Task<ConsoleView?> ConsoleViewOfAsync(Guid matchId, bool revealAll = true)
        => ConsoleViewOfAsync(matchId, new PublishScope(), revealAll);

    public async Task<ConsoleView?> ConsoleViewOfAsync(Guid matchId, PublishScope scope, bool revealAll = true)
    {
        var live = await reader.ReadLiveAsync(matchId);
        if (live is null) return null;

        var match = await matches.GetMatchByIdAsync(matchId.ToString());
        var started = live.State.ValueKind == JsonValueKind.Object && live.State.EnumerateObject().Any();
        var waiting = LiveFacts.IsWaitingState(live.State);
        object? roundState = null;

        Dictionary<string, object?> projection;
        if (started && waiting)
        {
            var waitingBoard = await ScoreTableAsync(match, live);
            projection = new Dictionary<string, object?>
            {
                ["matchId"] = matchId.ToString(),
                ["roundId"] = live.RoundId,
                ["version"] = live.Version,
                ["stage"] = "lobby",
                ["open"] = new List<object?>(),
                ["table"] = LiveView.RankTable(waitingBoard.Rows, waitingBoard.TieBreak),
                ["answers"] = new List<object>()
            };
        }
        else if (started)
        {
            var state = LiveState.ParseRoundState(live.RoundId, live.State);
            roundState = state;
            var board = await ScoreTableAsync(match, live);
            var view = LiveView.BuildPlayerView(new LiveView.ViewInput(
                matchId.ToString(),
                live.RoundId,
                live.Version,
                DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"),
                "",
                state,
                [],
                null,
                match.QuestionsList,
                board.Rows,
                revealAll,
                await RevealedAnswersAsync(matchId, state),
                board.TieBreak));
            view.Remove("me");
            var answerIds = AnswerQuestionIds(ActiveQuestionIds(view, roundState), live.RoundId, match.QuestionsList);
            view["answers"] = await AnswerRowsOfAsync(match, live.RoundId, answerIds);
            projection = view;
        }
        else
        {
            var board = await ScoreTableAsync(match, live);
            projection = new Dictionary<string, object?>
            {
                ["matchId"] = matchId.ToString(),
                ["roundId"] = live.RoundId,
                ["version"] = live.Version,
                ["stage"] = "pending",
                ["open"] = new List<object?>(),
                ["table"] = LiveView.RankTable(board.Rows, board.TieBreak),
                ["me"] = new Dictionary<string, object?>()
            };
        }

        // One voice map on every projection: the console, the players and the LED all
        // read the same mic/deafen facts instead of each screen's own RTC room.
        projection["voice"] = await VoiceOfAsync(matchId);

        projection["questionMarks"] = await QuestionMarksOfAsync(match);

        var tieBreakView = await tieBreak.ViewAsync(matchId, live, null);
        if (tieBreakView is not null) projection["tiebreak"] = tieBreakView;

        return new ConsoleView(
            live.Version,
            live.RoundId,
            live.State,
            ConsoleQuestions(match.QuestionsList, ActiveQuestionIds(projection, roundState)),
            projection,
            LiveFacts.IsRoundEnded(live.RoundId, live.State),
            hub.ConnectedUsers(matchId.ToString()),
            LiveFacts.ConsoleFacts(live.RoundId, live.State,
                DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")),
            await scope.ControllerOfAsync(matchId, ControllerOfAsync));
    }

    public Task<Dictionary<string, object?>?> AudienceViewOfAsync(Guid matchId)
        => AudienceViewOfAsync(matchId, new PublishScope());

    /// <summary>
    /// What the LED reads, and nothing else: the player projection with <c>roundEnded</c> on
    /// it. It used to ship the whole console view — the round state, the frozen questions,
    /// the console facts — which the LED never read and a public, cookieless feed has no
    /// business carrying. Flat, because the screen dereferences <c>view.open</c> directly.
    /// </summary>
    public async Task<Dictionary<string, object?>?> AudienceViewOfAsync(Guid matchId, PublishScope scope)
    {
        var full = await ConsoleViewOfAsync(matchId, scope, revealAll: false);
        if (full is null) return null;
        var view = full.Projection;
        view.Remove("answers");
        view.Remove("questionMarks");
        view["roundEnded"] = full.RoundEnded;
        return view;
    }

    public sealed record Lobby(
        string Title,
        string Label,
        string Status,
        string? RoundId,
        List<object> Rounds,
        List<RankedScore> Table,
        List<string> Connected);

    public async Task<Lobby> LobbyOfAsync(Guid matchId)
    {
        var match = await matches.GetMatchByIdAsync(matchId.ToString());
        var tournament = await db.Tournaments.AsNoTracking()
            .FirstAsync(t => t.Id == match.TournamentId);

        var live = await reader.ReadLiveAsync(matchId);
        var board = await ScoreTableAsync(match, live);

        var ordered = MatchRounds.OrderedMatchRounds(tournament.RoundsList, match.RoundConfigsMap);

        string StatusOf(string id, JsonElement raw)
        {
            if (raw.ValueKind != JsonValueKind.Object || !raw.EnumerateObject().Any()) return "new";
            return LiveFacts.IsRoundEnded(id, raw) ? "ended" : "playing";
        }

        var rounds = ordered.Select(id =>
        {
            JsonElement raw;
            if (live is not null && live.RoundId == id)
                raw = live.State;
            else if (live is not null && live.Archive.TryGetValue(id, out var archived))
                raw = archived;
            else
                raw = default;

            string status;
            if (live is null)
            {
                status = "new";
            }
            else if (live.RoundId == id)
            {
                status = StatusOf(id, live.State);
            }
            else
            {
                status = StatusOf(id, raw);
            }

            return (object)new Dictionary<string, object?>
            {
                ["id"] = id,
                ["name"] = tournament.RoundsList.FirstOrDefault(r => r.Id == id)?.Name ?? id,
                ["status"] = status
            };
        }).ToList();

        return new Lobby(
            tournament.Name,
            match.Label,
            match.Status.ToString(),
            live?.RoundId ?? (ordered.Count > 0 ? ordered[0] : null),
            rounds,
            LiveView.RankTable(board.Rows, board.TieBreak),
            hub.ConnectedUsers(matchId.ToString()));
    }

    public async Task<Dictionary<string, object?>> PlayerViewOfAsync(Guid matchId, Guid userId)
    {
        var match = await matches.GetMatchByIdAsync(matchId.ToString());
        var live = await reader.ReadLiveAsync(matchId)
            ?? throw new LiveNotFoundError(matchId.ToString());

        if (live.State.ValueKind != JsonValueKind.Object || !live.State.EnumerateObject().Any())
        {
            var pendingBoard = await ScoreTableAsync(match, live);
            return await WithTieBreakAsync(matchId, userId, live, new Dictionary<string, object?>
            {
                ["matchId"] = matchId.ToString(),
                ["roundId"] = live.RoundId,
                ["version"] = live.Version,
                ["stage"] = "pending",
                ["open"] = new List<object?>(),
                ["table"] = LiveView.RankTable(pendingBoard.Rows, pendingBoard.TieBreak),
                ["me"] = new Dictionary<string, object?>()
            });
        }

        if (LiveFacts.IsWaitingState(live.State))
        {
            var waitingBoard = await ScoreTableAsync(match, live);
            return await WithTieBreakAsync(matchId, userId, live, new Dictionary<string, object?>
            {
                ["matchId"] = matchId.ToString(),
                ["roundId"] = live.RoundId,
                ["version"] = live.Version,
                ["stage"] = "lobby",
                ["open"] = new List<object?>(),
                ["table"] = LiveView.RankTable(waitingBoard.Rows, waitingBoard.TieBreak),
                ["me"] = new Dictionary<string, object?>()
            });
        }

        var state = LiveState.ParseRoundState(live.RoundId, live.State);
        var board = await ScoreTableAsync(match, live);
        return await WithTieBreakAsync(matchId, userId, live, LiveView.BuildPlayerView(new LiveView.ViewInput(
            matchId.ToString(),
            live.RoundId,
            live.Version,
            DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"),
            userId.ToString(),
            state,
            (await reader.ReadPlayerAnswersAsync(matchId, userId))
                .Select(a => new SubmittedAnswerRow(
                    a.QuestionId, a.Verdict, a.AnsweredMs, AnswerValueOf(a.Value))).ToList(),
            (await reader.ReadJudgedAnswersAsync(matchId))
                .Select(a => new JudgedRow(a.QuestionId, a.UserId, a.Verdict, a.AnsweredMs)).ToList(),
            match.QuestionsList,
            board.Rows,
            RevealedAnswers: await RevealedAnswersAsync(matchId, state),
            TieBreak: board.TieBreak)));
    }

    private static AnswerValue? AnswerValueOf(JsonElement raw)
    {
        if (raw.ValueKind != JsonValueKind.Object) return null;
        try
        {
            return raw.Deserialize<AnswerValue>(JsonApi.Options);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private async Task<Dictionary<string, object?>> WithTieBreakAsync(
        Guid matchId, Guid userId, LiveReader.LiveSnapshot live, Dictionary<string, object?> view)
    {
        view["voice"] = await VoiceOfAsync(matchId);
        var tieBreakView = await tieBreak.ViewAsync(matchId, live, userId);
        if (tieBreakView is not null) view["tiebreak"] = tieBreakView;
        return view;
    }

    /// <summary>Every seated device's own voice state, keyed by user id.</summary>
    public async Task<Dictionary<string, MatchVoice>> VoiceOfAsync(Guid matchId)
        => await db.MatchVoices.AsNoTracking()
            .Where(v => v.MatchId == matchId)
            .Select(v => new { v.UserId, v.MicOn, v.Deafen })
            .ToDictionaryAsync(
                v => v.UserId.ToString(),
                v => new MatchVoice(v.MicOn, v.Deafen));

    public sealed record MatchVoice(bool MicOn, bool Deafen);
}
