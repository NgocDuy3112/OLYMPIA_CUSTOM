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
    // Snowflakes must be unique per run: the test schema persists between runs.
    private static long discordSeq = Random.Shared.NextInt64(100_000_000_000_000_000, 900_000_000_000_000_000);

    private AOCDbContext db = null!;

    private static string NextDiscordId() => (Interlocked.Increment(ref discordSeq)).ToString();

    private static async Task<AOCDbContext> DatabaseAsync()
    {
        await AuthTestDb.EnsureSchemaAsync();
        return AuthTestDb.OpenDb();
    }

    private sealed record Seeded(Guid MatchId, Guid AnswererId, string AnswererDiscord,
        string RivalDiscord, Guid UnlinkedId, DiscordVoice Voice, DiscordRestClient Client);

    private Func<DiscordCall, CancellationToken, Task<string?>> Sender(bool throwing = false) => (call, _) =>
    {
        calls.Add(call);
        if (throwing) throw new HttpRequestException("discord said no");
        return Task.FromResult<string?>(call.Method == HttpMethod.Post ? "999" : null);
    };

    private DiscordVoice VoiceWith(Func<DiscordCall, CancellationToken, Task<string?>> send)
    {
        // One context per scope, like the host: the mute and the timer's unmute are dispatched
        // concurrently, and two dispatches sharing one DbContext would kill each other.
        var services = new ServiceCollection();
        services.AddScoped(_ => AuthTestDb.OpenDb());
        var provider = services.BuildServiceProvider();
        var client = new DiscordRestClient(new DiscordBotOptions("bot-token", GuildId), send);
        return new DiscordVoice(provider.GetRequiredService<IServiceScopeFactory>(), client,
            NullLogger<DiscordVoice>.Instance);
    }

    private async Task<Seeded> SeedAsync(bool throwing = false, DiscordVoice? voice = null)
    {
        var harness = McpToolHarness.Open();
        db = harness.Db;
        var ownerId = await harness.SeedUserAsync(UserRole.OPERATOR);
        var tournamentId = await harness.SeedTournamentAsync(ownerId, Visibility.PRIVATE, "ve-dich");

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
            // questions is a jsonb ARRAY on every real match — `{}` would be an
            // object and poisons jsonb_array_elements() in queries that scan all matches.
            Questions = JsonDefaults.Serialize(Array.Empty<object>()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        var send = Sender(throwing);
        var client = new DiscordRestClient(new DiscordBotOptions("bot-token", GuildId), send);
        return new Seeded(matchId, answerer.Id, answererDiscord, rivalDiscord,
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
            // The answerer is explicitly made audible (a stale mute must not silence the speaker).
            Assert.Contains(calls, call =>
                call.Path == MemberPath(seeded.AnswererDiscord) && !IsMute(call));
            // A contestant without a Discord id is skipped, not an error.
            Assert.DoesNotContain(calls, call => call.Path.Contains(seeded.UnlinkedId.ToString()));
        }
        finally
        {
            await seeded.Client.SetMemberAsync("0", false, false, CancellationToken.None);
        }
    }

    [DbFact]
    public async Task A_buzz_unmutes_every_seated_contestant()
    {
        var seeded = await SeedAsync();
        seeded.Voice.OnBuzz(seeded.MatchId);

        await WaitForAsync(() => calls.Count >= 2);

        Assert.All(calls, call => Assert.False(IsMute(call)));
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord));
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.AnswererDiscord));
        Assert.Equal(2, calls.Count);
    }

    [DbFact]
    public async Task The_buzz_window_timer_unmutes_everyone_when_nobody_buzzes()
    {
        var seeded = await SeedAsync();
        seeded.Voice.ScheduleUnmute(seeded.MatchId, TimeSpan.FromMilliseconds(80));

        await WaitForAsync(() => calls.Count >= 2);

        Assert.All(calls, call => Assert.False(IsMute(call)));
    }

    [DbFact]
    public async Task A_buzz_drops_the_pending_timer()
    {
        var seeded = await SeedAsync();
        seeded.Voice.ScheduleUnmute(seeded.MatchId, TimeSpan.FromMilliseconds(120));
        seeded.Voice.OnBuzz(seeded.MatchId);

        await WaitForAsync(() => calls.Count >= 2);
        var afterBuzz = calls.Count;

        await Task.Delay(300);
        Assert.Equal(afterBuzz, calls.Count);
    }

    [DbFact]
    public async Task Resolving_a_question_unmutes_everyone_and_cancels_the_timer()
    {
        var seeded = await SeedAsync();
        seeded.Voice.ScheduleUnmute(seeded.MatchId, TimeSpan.FromMilliseconds(120));

        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, StartedClock(seeded.AnswererId, Guid.NewGuid())),
            new LiveAction.VeDichCloseQuestion());

        await WaitForAsync(() => calls.Count >= 2);
        var afterResolve = calls.Count;
        await Task.Delay(300);
        Assert.Equal(afterResolve, calls.Count);
    }

    [DbFact]
    public async Task A_discord_failure_is_swallowed_and_never_touches_the_state()
    {
        var seeded = await SeedAsync(throwing: true);
        var voice = VoiceWith(Sender(throwing: true));

        // Neither the fire-and-forget hook nor the awaited call may throw.
        voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, StartedClock(seeded.AnswererId, Guid.NewGuid())),
            new LiveAction.VeDichStartClock());

        await WaitForAsync(() => calls.Count >= 1);
        await voice.UnmuteAllAsync(seeded.MatchId, CancellationToken.None);
        await WaitForAsync(() => calls.Count >= 2);
        Assert.NotEmpty(calls);
    }

    [DbFact]
    public async Task Other_rounds_and_unrelated_actions_are_left_alone()
    {
        var seeded = await SeedAsync();
        var state = StartedClock(seeded.AnswererId, Guid.NewGuid());

        seeded.Voice.PostApply(seeded.MatchId, "but-pha", Record(seeded.MatchId, state, "but-pha"),
            new LiveAction.VeDichStartClock());
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich", Record(seeded.MatchId, state),
            new LiveAction.VeDichPick("question", "1"));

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
        voice.OnBuzz(Guid.NewGuid());

        await Task.Delay(150);
        Assert.Empty(calls);
    }

    /// <summary>
    /// The reveal that opens an ASSIGN duel: `BuzzPair`, the race starts now and runs for the
    /// question's clock. No `startClock` follows — this reveal IS the start.
    /// </summary>
    private static JsonElement RevealedDuel(Guid pairA, Guid pairB, DateTime? closesAt = null,
        int? seconds = 30)
    {
        var now = DateTime.UtcNow;
        var question = new VeDichQuestion { Id = Guid.NewGuid().ToString(), Value = 30 };
        var state = new VeDichState
        {
            Phase = 2,
            Players =
            [
                new VeDichPlayerState { Id = pairA.ToString(), Powers = PowerSet.Fresh() },
                new VeDichPlayerState { Id = pairB.ToString(), Powers = PowerSet.Fresh() }
            ],
            SelectedPlayerId = pairA.ToString(),
            PendingPicks = [question],
            Open = new OpenQuestion
            {
                Question = question,
                Answerer = pairA.ToString(),
                Revealed = true,
                Window = new AnswerWindow
                {
                    Mode = AnswerMode.Buzz,
                    Eligibility = AnswerEligibility.Pair,
                    PairA = pairA.ToString(),
                    PairB = pairB.ToString(),
                    OpenedAt = now.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"),
                    // The state validator requires `seconds` on every Buzz window; a deadline is
                    // the derived field and only appears once the clock has actually opened.
                    Seconds = seconds,
                    ClosesAt = closesAt?.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
                }
            }
        };
        return JsonSerializer.SerializeToElement(state, JsonApi.Options);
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

    [Fact]
    public void The_race_delay_comes_from_the_window_deadline()
    {
        var closesAt = DateTime.UtcNow.AddSeconds(30);
        var record = Record(Guid.NewGuid(),
            RevealedDuel(Guid.NewGuid(), Guid.NewGuid(), closesAt: closesAt, seconds: 30));

        var race = DiscordVoice.DuelRace(record);

        Assert.NotNull(race);
        var remaining = race!.Value.Delay;
        Assert.InRange(remaining, TimeSpan.FromSeconds(25), TimeSpan.FromSeconds(31));
    }

    [Fact]
    public void An_oral_reveal_is_not_a_race()
    {
        var record = Record(Guid.NewGuid(), RevealedOral(Guid.NewGuid()));
        Assert.Null(DiscordVoice.DuelRace(record));
    }

    [DbFact]
    public async Task Starting_a_duel_clock_mutes_everyone_but_the_two_duelists()
    {
        var seeded = await SeedAsync();
        try
        {
            seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
                Record(seeded.MatchId, RevealedDuel(seeded.AnswererId, seeded.UnlinkedId, seconds: 30)),
                new LiveAction.VeDichStartClock());

            // Seats are [answerer, rival, unlinked]; the rival is the only one outside the duel,
            // so the two Discord-linked calls are "mute the rival" and "make the duelist audible".
            await WaitForAsync(() => calls.Count >= 2);

            Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && IsMute(call));
            // The duelists are made audible explicitly, even the one Discord has no id for.
            Assert.DoesNotContain(calls, call =>
                call.Path == MemberPath(seeded.AnswererDiscord) && IsMute(call));
            Assert.Contains(calls, call =>
                call.Path == MemberPath(seeded.AnswererDiscord) && !IsMute(call));
            Assert.Equal(2, calls.Count);
        }
        finally
        {
            await seeded.Client.SetMemberAsync("0", false, false, CancellationToken.None);
        }
    }

    [DbFact]
    public async Task A_duel_clock_schedules_the_unmute_at_the_race_deadline()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, RevealedDuel(seeded.AnswererId, seeded.UnlinkedId,
                closesAt: DateTime.UtcNow.AddMilliseconds(200))),
            new LiveAction.VeDichStartClock());

        // Mute (rival + duelist audible) then unmute all (rival + duelist) — the timer is what
        // brings the second pair, and it is derived from the window's own deadline.
        await WaitForAsync(() => calls.Count >= 4);
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && IsMute(call));
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && !IsMute(call));
    }

    [DbFact]
    public async Task A_duel_clock_without_a_deadline_falls_back_to_its_opening_length()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, RevealedDuel(seeded.AnswererId, seeded.UnlinkedId, seconds: 1)),
            new LiveAction.VeDichStartClock());

        // The fallback is the window's own length: mute twice, then unmute twice.
        await WaitForAsync(() => calls.Count >= 4);
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && IsMute(call));
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && !IsMute(call));
    }

    [DbFact]
    public async Task A_buzz_during_the_race_drops_the_duel_timer()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, RevealedDuel(seeded.AnswererId, seeded.UnlinkedId,
                closesAt: DateTime.UtcNow.AddMilliseconds(150))),
            new LiveAction.VeDichStartClock());

        seeded.Voice.OnBuzz(seeded.MatchId);

        await WaitForAsync(() => calls.Count >= 4);
        var afterBuzz = calls.Count;

        // The race clock would have fired inside this window; a buzz must have dropped it.
        await Task.Delay(400);
        Assert.Equal(afterBuzz, calls.Count);
    }

    [DbFact]
    public async Task A_normal_oral_clock_mutes_the_room_around_the_answerer()
    {
        var seeded = await SeedAsync();
        seeded.Voice.PostApply(seeded.MatchId, "ve-dich",
            Record(seeded.MatchId, RevealedOral(seeded.AnswererId)),
            new LiveAction.VeDichStartClock());

        // The solo flow keeps its old rule: the room is muted around the answerer and
        // there is no race timer to park.
        await WaitForAsync(() => calls.Count >= 1);
        Assert.Contains(calls, call => call.Path == MemberPath(seeded.RivalDiscord) && IsMute(call));

        var after = calls.Count;
        await Task.Delay(150);
        Assert.Equal(after, calls.Count);
    }

    public void Dispose() => db?.Dispose();
}
