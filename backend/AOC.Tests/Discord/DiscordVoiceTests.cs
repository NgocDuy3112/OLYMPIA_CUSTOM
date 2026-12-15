using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using AOC.Api.Http;
using AOC.Api.Modules.Discord;
using AOC.Api.Modules.Live;
using AOC.Domain.Contracts;
using AOC.Domain.Gameplay.Turns;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Tests.Auth;
using AOC.Tests.Modules;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AOC.Tests.Discord;

/// <summary>
/// The voice rule for Về Đích Riêng, pinned without the network: the sender records the calls,
/// the DB holds the seats, and nothing here waits on Discord.
/// </summary>
public class DiscordVoiceTests : IDisposable
{
    private const string GuildId = "999888777666555444";

    private readonly List<DiscordCall> calls = [];
    private static long discordSeq = Random.Shared.NextInt64(100_000_000_000_000_000, 900_000_000_000_000_000);

    private AOCDbContext db = null!;

    private static string NextDiscordId() => (Interlocked.Increment(ref discordSeq)).ToString();

    private static async Task<AOCDbContext> DatabaseAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        return AuthTestDb.OpenDb();
    }

    private sealed record Seeded(Guid MatchId, Guid AnswererId, string AnswererDiscord,
        Guid RivalId, string RivalDiscord, Guid UnlinkedId, DiscordVoice Voice, DiscordRestClient Client);

    private Func<DiscordCall, CancellationToken, Task<string?>> Sender(bool throwing = false) => (call, _) =>
    {
        calls.Add(call);
        if (throwing) throw new HttpRequestException("discord said no");
        return Task.FromResult<string?>(call.Method == HttpMethod.Post ? "999" : null);
    };

    private DiscordVoice VoiceWith(Func<DiscordCall, CancellationToken, Task<string?>> send,
        string? envGuild = GuildId)
    {
        var services = new ServiceCollection();
        services.AddScoped(_ => AuthTestDb.OpenDb());
        var provider = services.BuildServiceProvider();
        var client = new DiscordRestClient(new DiscordBotOptions("bot-token", envGuild), send);
        return new DiscordVoice(provider.GetRequiredService<IServiceScopeFactory>(), client,
            NullLogger<DiscordVoice>.Instance);
    }

    private async Task<Seeded> SeedAsync(bool throwing = false, DiscordVoice? voice = null,
        string? tournamentGuild = null)
    {
        var harness = McpToolHarness.Open();
        db = harness.Db;
        var ownerId = await harness.SeedUserAsync(UserRole.OPERATOR);
        var tournamentId = await harness.SeedTournamentAsync(ownerId, Visibility.PRIVATE, "ve-dich");
        if (tournamentGuild is not null)
        {
            var row = await db.Tournaments.FirstAsync(t => t.Id == tournamentId);
            row.DiscordGuildId = tournamentGuild;
            await db.SaveChangesAsync();
        }

        var now = DateTime.UtcNow;
        var suffix = Guid.NewGuid().ToString("N")[..8];

        UserEntity Player(string name, string? discord)
        {
            var user = new UserEntity
            {
                Id = Guid.NewGuid(),
                Role = UserRole.PLAYER,
                Username = $"{name}-{suffix}",
                DisplayName = name,
                DiscordId = discord,
                TokenVersion = 1,
                CreatedAt = now,
                UpdatedAt = now
            };
            db.Users.Add(user);
            return user;
        }

        var answererDiscord = NextDiscordId();
        var rivalDiscord = NextDiscordId();
        var answerer = Player("answerer", answererDiscord);
        var rival = Player("rival", rivalDiscord);
        var unlinked = Player("unlinked", null);
        await db.SaveChangesAsync();

        var matchId = Guid.NewGuid();
        db.Matches.Add(new MatchEntity
        {
            Id = matchId,
            TournamentId = tournamentId,
            StageId = "stage",
            ScheduledAt = now,
            Label = $"discord-{suffix}",
            Status = MatchStatus.LIVE,
            Kind = MatchKind.STANDARD,
            Players = JsonDefaults.Serialize(new List<Seat>
            {
                new() { Kind = "user", UserId = answerer.Id.ToString(), Seed = 1 },
                new() { Kind = "user", UserId = rival.Id.ToString(), Seed = 2 },
                new() { Kind = "user", UserId = unlinked.Id.ToString(), Seed = 3 }
            }),
            RoundConfigs = JsonDefaults.EmptyObject,
            Questions = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var send = Sender(throwing);
        var client = new DiscordRestClient(new DiscordBotOptions("bot-token", GuildId), send);
        return new Seeded(matchId, answerer.Id, answererDiscord, rival.Id, rivalDiscord,
            unlinked.Id, voice ?? VoiceWith(send), client);
    }

    private static JsonElement StartedClock(Guid answerer, Guid rival)
    {
        var now = DateTime.UtcNow;
        var question = new VeDichQuestion { Id = Guid.NewGuid().ToString(), Value = 20 };
        var state = new VeDichState
        {
            Phase = 2,
            Players =
            [
                new VeDichPlayerState { Id = answerer.ToString(), Powers = PowerSet.Fresh() },
                new VeDichPlayerState { Id = rival.ToString(), Powers = PowerSet.Fresh() }
            ],
            SelectedPlayerId = answerer.ToString(),
            PendingPicks = [question],
            Open = new OpenQuestion
            {
                Question = question,
                Answerer = answerer.ToString(),
                Revealed = true,
                Window = AnswerWindow.OralCurrentTurn(answerer.ToString())
                    .OpenFor(now.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), 30)
            }
        };
        return JsonSerializer.SerializeToElement(state, JsonApi.Options);
    }

    private static LiveRecord<JsonElement> Record(Guid matchId, JsonElement state,
        string roundId = "ve-dich")
        => new(1, roundId, state, []);

    private static async Task WaitForAsync(Func<bool> done)
    {
        var deadline = DateTime.UtcNow.AddSeconds(5);
        while (!done())
        {
            if (DateTime.UtcNow > deadline) throw new TimeoutException("discord call never arrived");
            await Task.Delay(20);
        }
    }

    private static string MemberPath(string discordId) => $"/api/v10/guilds/{GuildId}/members/{discordId}";

    private static bool IsMute(DiscordCall call) => JsonSerializer.Serialize(call.Body).Contains("\"mute\":true");

    private static bool IsDeaf(DiscordCall call) => JsonSerializer.Serialize(call.Body).Contains("\"deaf\":true");

    [DbFact]
    public async Task Start_clock_mutes_every_seated_contestant_but_the_answerer()
    {
        var seeded = await SeedAsync();
        try
        {
            seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
                Record(seeded.MatchId, StartedClock(seeded.AnswererId, Guid.NewGuid())),
                new LiveAction.VeDichStartClock());

            await WaitForAsync(() => calls.Count >= 2);

            Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && IsMute(call));
            Assert.Contains(calls, call =>
                call.Path == MemberPath(seeded.AnswererDiscord) && !IsMute(call));
            Assert.DoesNotContain(calls, call => call.Path.Contains(seeded.UnlinkedId.ToString()));
        }
        finally
        {
            await seeded.Client.SetMemberAsync(GuildId, "0", false, false,
                CancellationToken.None);
        }
    }

    [DbFact]
    public async Task A_tournaments_own_guild_wins_over_the_env_default()
    {
        const string tournamentGuild = "555666777888999000";
        var seeded = await SeedAsync(tournamentGuild: tournamentGuild);
        try
        {
            seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
                Record(seeded.MatchId, StartedClock(seeded.AnswererId, Guid.NewGuid())),
                new LiveAction.VeDichStartClock());

            await WaitForAsync(() => calls.Count >= 2);

            var tournamentPath = $"/api/v10/guilds/{tournamentGuild}/members/";
            Assert.Contains(calls, call =>
                call.Path == tournamentPath + seeded.RivalDiscord && IsMute(call));
            Assert.DoesNotContain(calls, call => call.Path.Contains($"/guilds/{GuildId}/"));
        }
        finally
        {
            await seeded.Client.SetMemberAsync(tournamentGuild, "0", false, false,
                CancellationToken.None);
        }
    }

    [DbFact]
    public async Task Without_a_guild_anywhere_no_member_patch_is_sent()
    {
        var seeded = await SeedAsync(voice: VoiceWith(Sender(), envGuild: null));

        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, StartedClock(seeded.AnswererId, Guid.NewGuid())),
            new LiveAction.VeDichStartClock());
        seeded.Voice.OnBuzz(seeded.MatchId, seeded.AnswererId.ToString());

        await Task.Delay(200);
        Assert.Empty(calls);
    }

    [DbFact]
    public async Task A_buzz_leaves_only_the_buzzer_audible()
    {
        var seeded = await SeedAsync();
        seeded.Voice.OnBuzz(seeded.MatchId, seeded.RivalId.ToString());

        await WaitForAsync(() => calls.Count >= 2);

        Assert.Contains(calls, call => call.Path == MemberPath(seeded.AnswererDiscord) && IsMute(call));
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && !IsMute(call));
        Assert.All(calls, call => Assert.DoesNotContain(seeded.UnlinkedId.ToString(), call.Path));
    }

    [DbFact]
    public async Task The_buzz_window_mutes_everyone()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, BuzzWindow(seeded.AnswererId)),
            new LiveAction.VeDichCloseCurrentAnswer());

        await WaitForAsync(() => calls.Count >= 2);

        Assert.Contains(calls, call => call.Path == MemberPath(seeded.AnswererDiscord) && IsMute(call));
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && IsMute(call));
    }

    [DbFact]
    public async Task The_buzz_of_a_player_silences_the_answerer_too()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, BuzzWindow(seeded.AnswererId, buzzer: seeded.RivalId)),
            new LiveAction.VeDichBuzz(seeded.RivalId.ToString()));

        await WaitForAsync(() => calls.Count >= 2);

        Assert.Contains(calls, call => call.Path == MemberPath(seeded.AnswererDiscord) && IsMute(call));
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && !IsMute(call));
    }

    [DbFact]
    public async Task Repeating_the_same_state_sends_no_more_patches()
    {
        var seeded = await SeedAsync();
        var record = Record(seeded.MatchId, StartedClock(seeded.AnswererId, seeded.RivalId));

        seeded.Voice.PostApply(seeded.MatchId, "ve-dich", record, new LiveAction.VeDichStartClock());
        await WaitForAsync(() => calls.Count >= 2);
        var after = calls.Count;

        seeded.Voice.PostApply(seeded.MatchId, "ve-dich", record, new LiveAction.VeDichJudge(seeded.AnswererId.ToString(), true));
        await Task.Delay(150);

        Assert.Equal(after, calls.Count);
    }

    [DbFact]
    public async Task Ending_the_round_unmutes_everyone()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, StartedClock(seeded.AnswererId, seeded.RivalId)),
            new LiveAction.VeDichStartClock());
        await WaitForAsync(() => calls.Count >= 2);

        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, StartedClock(seeded.AnswererId, seeded.RivalId)),
            new LiveAction.RoundGoTo("khoi-dong"));

        await WaitForAsync(() => calls.Count >= 4);
        var after = calls.Count;
        Assert.All(calls.Skip(after - 2), call => Assert.False(IsMute(call)));
    }

    [DbFact]
    public async Task The_match_ending_unmutes_everyone()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, StartedClock(seeded.AnswererId, seeded.RivalId)),
            new LiveAction.VeDichStartClock());
        await WaitForAsync(() => calls.Count >= 2);

        seeded.Voice.OnMatchEnded(seeded.MatchId);

        await WaitForAsync(() => calls.Count >= 4);
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && !IsMute(call));
        Assert.All(calls.Skip(calls.Count - 2), call => Assert.False(IsMute(call)));
    }

    [DbFact]
    public async Task Khoi_dong_rieng_leaves_only_the_turn_player_audible()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "khoi-dong",
            Record(seeded.MatchId, KhoiDongRieng(seeded.RivalId), "khoi-dong"),
            new LiveAction.KhoiDongStartClock());

        await WaitForAsync(() => calls.Count >= 2);

        Assert.Contains(calls, call => call.Path == MemberPath(seeded.AnswererDiscord) && IsMute(call));
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && !IsMute(call));
    }

    [DbFact]
    public async Task Closing_the_question_mutes_the_room_until_the_next_clock()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, RevealedOral(seeded.AnswererId)),
            new LiveAction.VeDichStartClock());
        await WaitForAsync(() => calls.Count >= 2);

        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, ClosedQuestion(seeded.AnswererId)),
            new LiveAction.VeDichCloseQuestion());

        await WaitForAsync(() => calls.Count >= 4);
        Assert.All(calls.Skip(calls.Count - 2), call => Assert.True(IsMute(call)));
    }

    [DbFact]
    public async Task A_discord_failure_is_swallowed_and_never_touches_the_state()
    {
        var seeded = await SeedAsync(throwing: true);
        var voice = VoiceWith(Sender(throwing: true));

        voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, StartedClock(seeded.AnswererId, Guid.NewGuid())),
            new LiveAction.VeDichStartClock());

        await WaitForAsync(() => calls.Count >= 1);
        await voice.UnmuteAllAsync(seeded.MatchId, CancellationToken.None);
        await WaitForAsync(() => calls.Count >= 2);
        Assert.NotEmpty(calls);
    }

    [DbFact]
    public async Task Typed_rounds_are_left_alone()
    {
        var seeded = await SeedAsync();
        var state = StartedClock(seeded.AnswererId, seeded.RivalId);

        seeded.Voice.PostApply(seeded.MatchId, "but-pha", Record(seeded.MatchId, state, "but-pha"),
            new LiveAction.ButPhaStart());
        seeded.Voice.PostApply(seeded.MatchId, "giai-ma", Record(seeded.MatchId, state, "giai-ma"),
            new LiveAction.GiaiMaStartKeywordWindow());

        await Task.Delay(150);
        Assert.Empty(calls);
    }

    [DbFact]
    public async Task Without_credentials_nothing_is_sent()
    {
        db = await DatabaseAsync();
        var client = new DiscordRestClient(new DiscordBotOptions(null, null), Sender());
        var services = new ServiceCollection();
        services.AddScoped(_ => AuthTestDb.OpenDb());
        var voice = new DiscordVoice(
            services.BuildServiceProvider().GetRequiredService<IServiceScopeFactory>(),
            client, NullLogger<DiscordVoice>.Instance);

        voice.PostApply(Guid.NewGuid(), "ve-dich", Record(Guid.NewGuid(), JsonDefaults.EmptyObject),
            new LiveAction.VeDichStartClock());
        voice.OnBuzz(Guid.NewGuid(), Guid.NewGuid().ToString());
        voice.OnMatchEnded(Guid.NewGuid());

        await Task.Delay(150);
        Assert.Empty(calls);
    }

    /// <summary>The same reveal, but a normal oral question: `startClock` mutes, not the reveal.</summary>
    private static JsonElement RevealedOral(Guid answerer)
    {
        var now = DateTime.UtcNow;
        var question = new VeDichQuestion { Id = Guid.NewGuid().ToString(), Value = 20 };
        var state = new VeDichState
        {
            Phase = 2,
            Players = [new VeDichPlayerState { Id = answerer.ToString(), Powers = PowerSet.Fresh() }],
            SelectedPlayerId = answerer.ToString(),
            PendingPicks = [question],
            Open = new OpenQuestion
            {
                Question = question,
                Answerer = answerer.ToString(),
                Revealed = true,
                Window = AnswerWindow.OralCurrentTurn(answerer.ToString())
                    .OpenFor(now.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), 30)
            }
        };
        return JsonSerializer.SerializeToElement(state, JsonApi.Options);
    }

    /// <summary>Phase 1 (Chung): the console ticks each seat, so there is no speaker to keep
    /// audible and nobody may be muted for it.</summary>
    private static JsonElement ChungClock()
    {
        var now = DateTime.UtcNow;
        var question = new VeDichQuestion { Id = Guid.NewGuid().ToString(), Value = 20 };
        var state = new VeDichState
        {
            Phase = 1,
            Open = new OpenQuestion
            {
                Question = question,
                Answerer = "",
                Revealed = true,
                Window = AnswerWindow.TypedEveryone(30)
                    .OpenFor(now.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), 30)
            }
        };
        return JsonSerializer.SerializeToElement(state, JsonApi.Options);
    }

    [DbFact]
    public async Task Phase_one_chung_never_mutes_the_room()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, ChungClock()),
            new LiveAction.VeDichStartClock());

        await Task.Delay(200);
        Assert.All(calls, call => Assert.False(IsMute(call)));
    }

    [DbFact]
    public async Task A_normal_oral_clock_mutes_the_room_around_the_answerer()    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, RevealedOral(seeded.AnswererId)),
            new LiveAction.VeDichStartClock());

        await WaitForAsync(() => calls.Count >= 1);
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && IsMute(call));

        var after = calls.Count;
        await Task.Delay(150);
        Assert.Equal(after, calls.Count);
    }

    private static JsonElement BuzzWindow(Guid answerer, Guid? buzzer = null)
    {
        var now = DateTime.UtcNow;
        var question = new VeDichQuestion { Id = Guid.NewGuid().ToString(), Value = 20 };
        var window = AnswerWindow.OralCurrentTurn(answerer.ToString())
            .OpenFor(now.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), 30)
            .ReopenAsBuzz(answerer.ToString(), 5, now.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"));
        if (buzzer is { } who)
            window = window.Buzz(who.ToString(), now.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"));
        var state = new VeDichState
        {
            Phase = 2,
            Players = [new VeDichPlayerState { Id = answerer.ToString(), Powers = PowerSet.Fresh() }],
            SelectedPlayerId = answerer.ToString(),
            PendingPicks = [question],
            Open = new OpenQuestion
            {
                Question = question,
                Answerer = answerer.ToString(),
                Revealed = true,
                Window = window
            }
        };
        return JsonSerializer.SerializeToElement(state, JsonApi.Options);
    }

    private static JsonElement ClosedQuestion(Guid answerer)
    {
        var state = new VeDichState
        {
            Phase = 2,
            Players = [new VeDichPlayerState { Id = answerer.ToString(), Powers = PowerSet.Fresh() }],
            SelectedPlayerId = answerer.ToString()
        };
        return JsonSerializer.SerializeToElement(state, JsonApi.Options);
    }

    private static JsonElement KhoiDongRieng(Guid activePlayer)
    {
        var state = new KhoiDongState
        {
            Flow = Flow.rieng,
            Order = [activePlayer.ToString()],
            ActiveIndex = 0,
            Runs =
            {
                [activePlayer.ToString()] = new Phase1State
                {
                    BudgetS = 40,
                    PointsPerCorrect = 10,
                    QuestionIds = [Guid.NewGuid().ToString()]
                }
            }
        };
        return JsonSerializer.SerializeToElement(state, JsonApi.Options);
    }

    public void Dispose() => db?.Dispose();
}