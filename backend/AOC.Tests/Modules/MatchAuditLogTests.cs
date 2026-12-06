using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Api.Modules.Live;
using AOC.Api.Modules.Live.TieBreak;
using AOC.Api.Modules.Matches;
using AOC.Api.Modules.Questions.Reads;
using AOC.Api.Realtime;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Audit;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class MatchAuditLogTests : IDisposable
{
    private readonly AOCDbContext db = AuthTestDb.OpenDb();

    public void Dispose() => db.Dispose();

    private const string RoutePattern = "/portal/matches/{matchId}/audit-log";

    private sealed record Seeded(
        Guid TournamentId,
        Guid MatchId,
        Guid OperatorId,
        Guid AdminId,
        Guid StrangerId,
        Guid PlayerId,
        Guid DeletedUserId,
        Guid FirstQuestionId,
        Guid SecondQuestionId,
        string LongQuestionText,
        Guid[] UserIds);

    private async Task<Seeded> SeedAsync(Guid? holderId = null, DateTime? heartbeatAt = null)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var now = DateTime.UtcNow;
        var operatorId = Guid.NewGuid();
        var adminId = Guid.NewGuid();
        var strangerId = Guid.NewGuid();
        var playerId = Guid.NewGuid();
        var deletedUserId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var matchId = Guid.NewGuid();
        var firstQuestionId = Guid.NewGuid();
        var secondQuestionId = Guid.NewGuid();
        var longQuestionText = "Canberra từng bị chọn làm thủ đô để dung hòa Sydney và Melbourne, lý do đầy đủ là gì?";

        foreach (var (id, role, name) in new[]
        {
            (operatorId, UserRole.OPERATOR, "Nguyễn Văn A"),
            (adminId, UserRole.ADMIN, "Quản Trị"),
            (strangerId, UserRole.OPERATOR, "Người Khác"),
            (playerId, UserRole.PLAYER, "Trần Thị B")
        })
        {
            db.Users.Add(new UserEntity
            {
                Id = id,
                Role = role,
                Username = $"log-{Guid.NewGuid():N}"[..20],
                DisplayName = name,
                TokenVersion = 1,
                CreatedAt = now,
                UpdatedAt = now
            });
        }
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Log cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = operatorId,
            Rounds = JsonDefaults.Serialize(new[]
            {
                new TournamentRound { Id = "khoi-dong", Name = "Khởi động", Order = 1, Chart = "bars" }
            }),
            Format = JsonDefaults.Serialize(new { }),
            Stages = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "s1",
            Label = "Vòng 1",
            Status = MatchStatus.LIVE,
            Players = JsonDefaults.Serialize(new[]
            {
                new Seat { Kind = "user", UserId = playerId.ToString(), Seed = 1 }
            }),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(new[]
            {
                new MatchQuestion
                {
                    Id = firstQuestionId.ToString(),
                    RoundId = "khoi-dong",
                    TurnId = "phase1",
                    Position = 0,
                    Mode = QuestionMode.text,
                    Kind = QuestionKind.TEXT,
                    QuestionText = "Thủ đô của Việt Nam là gì?",
                    Points = 10,
                    Payload = new QuestionPayload.Text(["Hà Nội"]),
                    SourceId = Guid.NewGuid().ToString()
                },
                new MatchQuestion
                {
                    Id = secondQuestionId.ToString(),
                    RoundId = "khoi-dong",
                    TurnId = "phase1",
                    Position = 1,
                    Mode = QuestionMode.text,
                    Kind = QuestionKind.TEXT,
                    QuestionText = longQuestionText,
                    Points = 10,
                    Payload = new QuestionPayload.Text(["Canberra"]),
                    SourceId = Guid.NewGuid().ToString()
                }
            }),
            ControllerId = holderId,
            ControllerHeartbeatAt = heartbeatAt,
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        return new Seeded(tournamentId, matchId, operatorId, adminId, strangerId, playerId,
            deletedUserId, firstQuestionId, secondQuestionId, longQuestionText,
            [operatorId, adminId, strangerId, playerId]);
    }

    private async Task RemoveAsync(Seeded seeded)
    {
        db.MatchEvents.RemoveRange(db.MatchEvents.Where(e => e.MatchId == seeded.MatchId));
        db.AuditEvents.RemoveRange(db.AuditEvents.Where(e => e.MatchId == seeded.MatchId));
        db.MatchLive.RemoveRange(db.MatchLive.Where(l => l.MatchId == seeded.MatchId));
        await db.SaveChangesAsync();
        db.Matches.RemoveRange(db.Matches.Where(m => m.Id == seeded.MatchId));
        db.Tournaments.RemoveRange(db.Tournaments.Where(t => t.Id == seeded.TournamentId));
        await db.SaveChangesAsync();
        db.Users.RemoveRange(db.Users.Where(u => seeded.UserIds.Contains(u.Id)));
        await db.SaveChangesAsync();
    }

    private void AddAudit(
        Guid matchId, string action, DateTime at,
        Guid? actorId = null, Guid? targetId = null, object? details = null)
    {
        db.AuditEvents.Add(new AuditEventEntity
        {
            Id = Guid.NewGuid(),
            Action = action,
            ActorId = actorId,
            TargetId = targetId,
            MatchId = matchId,
            CreatedAt = at,
            Details = details is null ? null : JsonSerializer.SerializeToElement(details)
        });
    }

    private void AddEvent(
        Guid matchId, MatchEventKind kind, DateTime at,
        Guid questionId, Guid userId, object payload)
    {
        db.MatchEvents.Add(new MatchEventEntity
        {
            Id = Guid.NewGuid(),
            MatchId = matchId,
            QuestionId = questionId,
            UserId = userId,
            RoundId = "khoi-dong",
            Kind = kind,
            Payload = JsonSerializer.SerializeToElement(payload),
            At = at
        });
    }

    private static WebApplication AppFor(AOCDbContext db)
    {
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddSingleton(db);
        builder.Services.AddSingleton(new SessionTokens());
        builder.Services.AddScoped<MatchAuditLogService>();
        var app = builder.Build();
        app.MapMatchAuditLogRoutes();
        return app;
    }

    private static RouteEndpoint EndpointOf(WebApplication app)
        => ((IEndpointRouteBuilder)app).DataSources
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Single(endpoint => endpoint.RoutePattern.RawText == RoutePattern);

    private static async Task<DefaultHttpContext> SendAsync(
        WebApplication app, Guid matchId, Guid? userId, string role, string query = "")
    {
        var http = new DefaultHttpContext { RequestServices = app.Services };
        http.Request.Method = "GET";
        http.Request.Path = $"/portal/matches/{matchId}/audit-log";
        http.Request.RouteValues = new RouteValueDictionary { ["matchId"] = matchId.ToString() };
        http.Request.QueryString = new QueryString(query.Length == 0 ? "" : "?" + query);
        if (userId is not null)
        {
            var token = new SessionTokens().SignSession(Surface.PORTAL,
                new SessionTokenPayload(userId.Value.ToString(), role, 1));
            http.Request.Headers.Cookie = $"{CookieNames.For(Surface.PORTAL)}={token}";
        }
        http.Response.Body = new MemoryStream();
        await EndpointOf(app).RequestDelegate!(http);
        http.Response.Body.Position = 0;
        return http;
    }

    private static async Task<JsonElement> BodyJsonAsync(DefaultHttpContext http)
    {
        using var document = await JsonDocument.ParseAsync(http.Response.Body);
        return document.RootElement.Clone();
    }

    [DbFact]
    public async Task A_portal_session_is_required()
    {
        var seeded = await SeedAsync();
        var app = AppFor(db);
        try
        {
            var error = await Assert.ThrowsAsync<ApiException>(
                () => SendAsync(app, seeded.MatchId, null, "OPERATOR"));
            Assert.Equal(401, error.Status);
        }
        finally
        {
            await app.DisposeAsync();
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_player_role_cannot_read_the_log()
    {
        var seeded = await SeedAsync();
        var app = AppFor(db);
        try
        {
            var error = await Assert.ThrowsAsync<ApiException>(
                () => SendAsync(app, seeded.MatchId, seeded.PlayerId, "PLAYER"));
            Assert.Equal(403, error.Status);
        }
        finally
        {
            await app.DisposeAsync();
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task The_controller_reads_the_log()
    {
        var seeded = await SeedAsync();
        db.Matches.Where(m => m.Id == seeded.MatchId)
            .ExecuteUpdate(setters => setters
                .SetProperty(m => m.ControllerId, seeded.OperatorId)
                .SetProperty(m => m.ControllerHeartbeatAt, DateTime.UtcNow));
        var app = AppFor(db);
        try
        {
            var http = await SendAsync(app, seeded.MatchId, seeded.OperatorId, "OPERATOR");
            Assert.Equal(200, http.Response.StatusCode);
            var body = await BodyJsonAsync(http);
            Assert.True(body.TryGetProperty("items", out _));
            Assert.False(body.GetProperty("hasMore").GetBoolean());
        }
        finally
        {
            await app.DisposeAsync();
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_fresh_holder_conflicts_for_another_operator_and_nothing_is_written()
    {
        var seeded = await SeedAsync();
        db.Matches.Where(m => m.Id == seeded.MatchId)
            .ExecuteUpdate(setters => setters
                .SetProperty(m => m.ControllerId, seeded.StrangerId)
                .SetProperty(m => m.ControllerHeartbeatAt, DateTime.UtcNow));
        var held = db.Matches.AsNoTracking().Single(m => m.Id == seeded.MatchId);

        var app = AppFor(db);
        try
        {
            var error = await Assert.ThrowsAsync<ApiException>(
                () => SendAsync(app, seeded.MatchId, seeded.OperatorId, "OPERATOR"));
            Assert.Equal(409, error.Status);

            // The GET is read-only: it neither claims the lease nor writes an audit row.
            var reloaded = db.Matches.AsNoTracking().Single(m => m.Id == seeded.MatchId);
            Assert.Equal(seeded.StrangerId, reloaded.ControllerId);
            Assert.Equal(held.ControllerHeartbeatAt, reloaded.ControllerHeartbeatAt);
            Assert.Equal(0, db.AuditEvents.Count(e => e.MatchId == seeded.MatchId));
        }
        finally
        {
            await app.DisposeAsync();
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_quiet_holder_still_owns_the_log_until_somebody_takes_the_match()
    {
        var seeded = await SeedAsync();
        db.Matches.Where(m => m.Id == seeded.MatchId)
            .ExecuteUpdate(setters => setters
                .SetProperty(m => m.ControllerId, seeded.StrangerId)
                .SetProperty(m => m.ControllerHeartbeatAt, DateTime.UtcNow.AddMinutes(-10)));
        var held = db.Matches.AsNoTracking().Single(m => m.Id == seeded.MatchId);
        var app = AppFor(db);
        try
        {
            // A lease that ran out says the desk is not answering, not that the match is
            // up for grabs — the log follows the match.
            var refused = await Assert.ThrowsAsync<ApiException>(
                () => SendAsync(app, seeded.MatchId, seeded.OperatorId, "OPERATOR"));
            Assert.Equal(409, refused.Status);

            // Reading must not renew the quiet lease either.
            var reloaded = db.Matches.AsNoTracking().Single(m => m.Id == seeded.MatchId);
            Assert.Equal(held.ControllerHeartbeatAt, reloaded.ControllerHeartbeatAt);

            // The way in is the takeover, and then the log is theirs to read.
            db.Matches.Where(m => m.Id == seeded.MatchId)
                .ExecuteUpdate(setters => setters.SetProperty(m => m.ControllerId, seeded.OperatorId));
            var http = await SendAsync(app, seeded.MatchId, seeded.OperatorId, "OPERATOR");
            Assert.Equal(200, http.Response.StatusCode);
        }
        finally
        {
            await app.DisposeAsync();
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_match_without_a_holder_is_readable()
    {
        var seeded = await SeedAsync();
        var app = AppFor(db);
        try
        {
            var http = await SendAsync(app, seeded.MatchId, seeded.AdminId, "ADMIN");
            Assert.Equal(200, http.Response.StatusCode);
        }
        finally
        {
            await app.DisposeAsync();
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_missing_match_is_not_found()
    {
        var seeded = await SeedAsync();
        var app = AppFor(db);
        try
        {
            var error = await Assert.ThrowsAsync<ApiException>(
                () => SendAsync(app, Guid.NewGuid(), seeded.OperatorId, "OPERATOR"));
            Assert.Equal(404, error.Status);
        }
        finally
        {
            await app.DisposeAsync();
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task Limit_and_before_are_validated()
    {
        var seeded = await SeedAsync();
        var app = AppFor(db);
        try
        {
            await Assert.ThrowsAsync<PaginationError>(
                () => SendAsync(app, seeded.MatchId, seeded.OperatorId, "OPERATOR", "limit=201"));
            await Assert.ThrowsAsync<PaginationError>(
                () => SendAsync(app, seeded.MatchId, seeded.OperatorId, "OPERATOR", "limit=0"));
            await Assert.ThrowsAsync<PaginationError>(
                () => SendAsync(app, seeded.MatchId, seeded.OperatorId, "OPERATOR", "before=not-a-date"));
        }
        finally
        {
            await app.DisposeAsync();
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task Entries_merge_across_sources_newest_first()
    {
        var seeded = await SeedAsync();
        try
        {
            var now = DateTime.UtcNow;
            AddAudit(seeded.MatchId, "answer_judged", now.AddSeconds(-1),
                seeded.OperatorId, seeded.PlayerId);
            AddEvent(seeded.MatchId, MatchEventKind.BUZZ, now.AddSeconds(-2),
                seeded.FirstQuestionId, seeded.PlayerId,
                new { kind = "BUZZ", buzzMs = 120, won = true });
            AddAudit(seeded.MatchId, "score_adjusted", now.AddSeconds(-3),
                seeded.OperatorId, seeded.PlayerId);
            AddEvent(seeded.MatchId, MatchEventKind.PICK, now.AddSeconds(-4),
                seeded.SecondQuestionId, seeded.PlayerId,
                new { kind = "PICK", turnId = "phase1", pickOrder = 1 });
            await db.SaveChangesAsync();

            var service = new MatchAuditLogService(db);
            var page = await service.ListAsync(seeded.MatchId, seeded.OperatorId, 50, null);

            Assert.False(page.HasMore);
            Assert.Equal(
                new[]
                {
                    "audit:answer_judged", "match_event:BUZZ",
                    "audit:score_adjusted", "match_event:PICK"
                },
                page.Items.Select(i => $"{i.Source}:{i.Action}").ToArray());

            var limited = await service.ListAsync(seeded.MatchId, seeded.OperatorId, 2, null);
            Assert.True(limited.HasMore);
            Assert.Equal(
                new[] { page.Items[0].Id, page.Items[1].Id },
                limited.Items.Select(i => i.Id).ToArray());

            var window = await service.ListAsync(seeded.MatchId, seeded.OperatorId, 50, page.Items[1].At);
            Assert.Equal(
                new[] { page.Items[2].Id, page.Items[3].Id },
                window.Items.Select(i => i.Id).ToArray());
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task Names_questions_and_details_are_resolved_without_ids()
    {
        var seeded = await SeedAsync();
        try
        {
            var now = DateTime.UtcNow;
            AddAudit(seeded.MatchId, "answer_judged", now.AddSeconds(-1),
                seeded.OperatorId, details: new { roundId = "khoi-dong", playerId = seeded.PlayerId, correct = true });
            AddAudit(seeded.MatchId, "score_adjusted", now.AddSeconds(-2),
                seeded.OperatorId, details: new { userId = seeded.DeletedUserId, delta = -5, reason = "nói leo" });
            AddEvent(seeded.MatchId, MatchEventKind.BUZZ, now.AddSeconds(-3),
                seeded.SecondQuestionId, seeded.PlayerId,
                new { kind = "BUZZ", buzzMs = 120, won = true });
            await db.SaveChangesAsync();

            var service = new MatchAuditLogService(db);
            var page = await service.ListAsync(seeded.MatchId, seeded.OperatorId, 50, null);

            var judged = page.Items.Single(i => i.Action == "answer_judged");
            Assert.Equal("Nguyễn Văn A", judged.ActorName);
            Assert.Equal("Trần Thị B", judged.TargetName);
            Assert.Null(judged.QuestionRef);
            var judgedDetails = judged.Details!.Value;
            Assert.Equal("Trần Thị B", judgedDetails.GetProperty("playerId").GetString());
            Assert.True(judgedDetails.GetProperty("correct").GetBoolean());

            var adjusted = page.Items.Single(i => i.Action == "score_adjusted");
            Assert.Equal(MatchLogEntry.DeletedUserName, adjusted.TargetName);
            Assert.Equal(MatchLogEntry.DeletedUserName,
                adjusted.Details!.Value.GetProperty("userId").GetString());

            var buzz = page.Items.Single(i => i.Action == "BUZZ");
            Assert.Equal("Trần Thị B", buzz.ActorName);
            Assert.Null(buzz.TargetName);
            Assert.NotNull(buzz.QuestionRef);
            Assert.Equal("khoi-dong", buzz.QuestionRef!.RoundId);
            Assert.Equal(2, buzz.QuestionRef.Order);
            Assert.Equal(seeded.LongQuestionText[..MatchLogEntry.QuestionTextMax] + "…",
                buzz.QuestionRef.Text);

            // Not a single raw user id leaves the server — not even inside details.
            var json = JsonSerializer.Serialize(page, JsonApi.Options);
            Assert.DoesNotContain(seeded.OperatorId.ToString(), json);
            Assert.DoesNotContain(seeded.PlayerId.ToString(), json);
            Assert.DoesNotContain(seeded.DeletedUserId.ToString(), json);
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_rule_error_is_logged_as_console_error_and_reraised()
    {
        var seeded = await SeedAsync();
        try
        {
            var now = DateTime.UtcNow;
            db.MatchLive.Add(new MatchLiveEntity
            {
                MatchId = seeded.MatchId,
                Version = 0,
                RoundId = "khoi-dong",
                State = JsonDefaults.Serialize(new { }),
                Archive = JsonDefaults.Serialize(new { }),
                UpdatedAt = now
            });
            await db.SaveChangesAsync();

            var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
            var live = new LiveService(db, new LiveReader(db), hub,
                new MatchesService(db, new MatchAssemblyService(db)),
                new TieBreakService(db, new QuestionReadStore(db), new LiveReader(db), hub),
                NullLogger<LiveService>.Instance);
            var audit = new AuditService(db, NullLogger<AuditService>.Instance, []);

            var error = await Assert.ThrowsAsync<RuleError>(() => LiveActionRun.ApplyAsync(
                LiveContextFor(), live, hub, audit,
                db.Matches.AsNoTracking().Single(m => m.Id == seeded.MatchId),
                seeded.OperatorId, seeded.TournamentId, seeded.MatchId, 0,
                new LiveAction.GiaiMaStart([], [])));
            Assert.Equal("WRONG_ROUND", error.Code);

            var row = db.AuditEvents.AsNoTracking()
                .Single(e => e.MatchId == seeded.MatchId && e.Action == "console_error");
            Assert.Equal(seeded.OperatorId, row.ActorId);
            var details = row.Details!.Value;
            Assert.Equal("WRONG_ROUND", details.GetProperty("code").GetString());
            Assert.Equal(409, details.GetProperty("status").GetInt32());
            Assert.Equal("giai-ma.start", details.GetProperty("actionKind").GetString());
            Assert.Equal(error.Message, details.GetProperty("message").GetString());
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_claim_conflict_is_logged_as_console_error_and_reraised()
    {
        var seeded = await SeedAsync();
        try
        {
            db.Matches.Where(m => m.Id == seeded.MatchId)
                .ExecuteUpdate(setters => setters
                    .SetProperty(m => m.ControllerId, seeded.StrangerId)
                    .SetProperty(m => m.ControllerHeartbeatAt, DateTime.UtcNow));

            var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
            var live = new LiveService(db, new LiveReader(db), hub,
                new MatchesService(db, new MatchAssemblyService(db)),
                new TieBreakService(db, new QuestionReadStore(db), new LiveReader(db), hub),
                NullLogger<LiveService>.Instance);
            var audit = new AuditService(db, NullLogger<AuditService>.Instance, []);

            var error = await Assert.ThrowsAsync<ApiException>(() => LiveActionRun.ApplyAsync(
                LiveContextFor(), live, hub, audit,
                db.Matches.AsNoTracking().Single(m => m.Id == seeded.MatchId),
                seeded.OperatorId, seeded.TournamentId, seeded.MatchId, 0,
                new LiveAction.GiaiMaStart([], [])));
            Assert.Equal(409, error.Status);

            var row = db.AuditEvents.AsNoTracking()
                .Single(e => e.MatchId == seeded.MatchId && e.Action == "console_error");
            var details = row.Details!.Value;
            Assert.Equal("Conflict", details.GetProperty("code").GetString());
            Assert.Equal(409, details.GetProperty("status").GetInt32());
            Assert.Equal(error.Message, details.GetProperty("message").GetString());
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [DbFact]
    public async Task A_draft_answer_is_logged_and_streamed_to_the_console()
    {
        var seeded = await SeedAsync();
        try
        {
            var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
            var received = new List<Dictionary<string, object?>>();
            hub.Subscribe(seeded.MatchId.ToString(), Subscriber("console", received));

            var drafts = new DraftAuditStore(db, NullLogger<DraftAuditStore>.Instance, hub);
            await drafts.RecordReviseAsync(seeded.MatchId, "khoi-dong", seeded.FirstQuestionId,
                seeded.PlayerId, "Hà Nội", "127.0.0.1", "vitest");

            // The draft shows up in the GET with names resolved …
            var page = await new MatchAuditLogService(db)
                .ListAsync(seeded.MatchId, seeded.OperatorId, 50, null);
            var drafted = Assert.Single(page.Items);
            Assert.Equal("answer_drafted", drafted.Action);
            Assert.Equal("Trần Thị B", drafted.TargetName);
            Assert.Equal("khoi-dong", drafted.QuestionRef!.RoundId);
            // … carrying the answer the journal line prints.
            Assert.Equal("Hà Nội", drafted.Details?.GetProperty("answer").GetString());

            // … and the same entry is streamed to the console subscribers of the match.
            var frame = Assert.Single(received);
            Assert.Equal("match_log", frame["type"]);
            var data = Assert.IsType<Protocol.MatchLogFrame>(frame["data"]);
            var entry = Assert.IsType<MatchLogItem>(data.Entry);
            Assert.Equal(drafted.Id, entry.Id);
            Assert.Equal("answer_drafted", entry.Action);
            Assert.True(entry.At > DateTime.UtcNow.AddMinutes(-1),
                "the streamed entry must carry the stored time, not the CLR default");

            // A resubmit only bumps `attempts` in place — no second frame for one
            // entry, and the answer the line was written with stays as it was.
            await drafts.RecordReviseAsync(seeded.MatchId, "khoi-dong", seeded.FirstQuestionId,
                seeded.PlayerId, "Đà Nẵng", "127.0.0.1", "vitest");
            Assert.Single(received);
            var after = await new MatchAuditLogService(db)
                .ListAsync(seeded.MatchId, seeded.OperatorId, 50, null);
            var bumped = Assert.Single(after.Items);
            Assert.Equal("Hà Nội", bumped.Details?.GetProperty("answer").GetString());
            Assert.Equal(2, bumped.Details?.GetProperty("attempts").GetInt32());
        }
        finally
        {
            await RemoveAsync(seeded);
        }
    }

    [Fact]
    public async Task Match_log_frames_reach_only_the_console_subscribers_of_that_match()
    {
        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var mine = Guid.NewGuid().ToString();
        var other = Guid.NewGuid().ToString();
        var consoleOfMine = new List<Dictionary<string, object?>>();
        var spectateOfMine = new List<Dictionary<string, object?>>();
        var consoleOfOther = new List<Dictionary<string, object?>>();

        hub.Subscribe(mine, Subscriber("console", consoleOfMine));
        hub.Subscribe(mine, Subscriber("spectate", spectateOfMine));
        hub.Subscribe(other, Subscriber("console", consoleOfOther));

        var entry = new MatchLogItem($"event:{Guid.NewGuid()}", MatchLogEntry.EventSource,
            "BUZZ", DateTime.UtcNow, "An", null, null, null);
        await hub.PublishLogAsync(mine,
            () => Task.FromResult(new List<MatchLogItem> { entry }));

        var frame = Assert.Single(consoleOfMine);
        Assert.Equal("match_log", frame["type"]);
        var data = Assert.IsType<Protocol.MatchLogFrame>(frame["data"]);
        Assert.Same(entry, data.Entry);
        Assert.Empty(spectateOfMine);
        Assert.Empty(consoleOfOther);
    }

    [Fact]
    public async Task A_failed_entry_build_is_swallowed_so_the_committed_write_stands()
    {
        var hub = new MatchHubRegistry(NullLogger<MatchHubRegistry>.Instance);
        var matchId = Guid.NewGuid().ToString();
        var received = new List<Dictionary<string, object?>>();
        hub.Subscribe(matchId, Subscriber("console", received));

        await hub.PublishLogAsync(matchId,
            () => throw new InvalidOperationException("match is gone"));

        Assert.Empty(received);
    }

    private static HubSubscriber Subscriber(string kind, List<Dictionary<string, object?>> received)
        => new("__console__", (_, _) => Task.CompletedTask,
            envelope =>
            {
                received.Add(envelope);
                return Task.CompletedTask;
            }, kind);

    private static HttpContext LiveContextFor()
        => new DefaultHttpContext { RequestServices = new ServiceCollection().BuildServiceProvider() };
}
