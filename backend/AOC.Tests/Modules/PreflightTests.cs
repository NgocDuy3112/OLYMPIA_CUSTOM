using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AOC.Api.Modules.Ops;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;
using AOC.Infrastructure.Media;
using AOC.Tests.Auth;
using Xunit;

namespace AOC.Tests.Modules;

public class PreflightTests
{
    private sealed record Seeded(Guid OwnerId, Guid TournamentId, Guid MatchId, Guid FirstSeatId, Guid SecondSeatId);

    private static MatchQuestion Question() => new()
    {
        Id = Guid.NewGuid().ToString(),
        RoundId = "khoi-dong",
        TurnId = "rieng",
        Position = 0,
        Mode = QuestionMode.text,
        Kind = QuestionKind.TEXT,
        QuestionText = "Câu hỏi",
        Points = 10,
        Payload = new QuestionPayload.Text(["Hà Nội"]),
        SourceId = Guid.NewGuid().ToString()
    };

    private static async Task<Seeded> SeedAsync(AOCDbContext db, int questionCount)
    {
        await AuthTestDb.EnsureSchemaAsync();
        var now = DateTime.UtcNow;
        var ownerId = Guid.NewGuid();
        var firstSeatId = Guid.NewGuid();
        var secondSeatId = Guid.NewGuid();
        var tournamentId = Guid.NewGuid();
        var matchId = Guid.NewGuid();

        db.Users.AddRange(
            new UserEntity
            {
                Id = ownerId,
                Role = UserRole.ADMIN,
                Username = $"pre-owner-{Guid.NewGuid():N}"[..22],
                DisplayName = "Owner",
                CreatedAt = now,
                UpdatedAt = now
            },
            new UserEntity
            {
                Id = firstSeatId,
                Role = UserRole.PLAYER,
                Username = $"pre-a-{Guid.NewGuid():N}"[..20],
                DisplayName = "An",
                DiscordId = "111111111111111111",
                CreatedAt = now,
                UpdatedAt = now
            },
            new UserEntity
            {
                Id = secondSeatId,
                Role = UserRole.PLAYER,
                Username = $"pre-b-{Guid.NewGuid():N}"[..20],
                DisplayName = "Bình",
                CreatedAt = now,
                UpdatedAt = now
            });
        await db.SaveChangesAsync();

        db.Tournaments.Add(new TournamentEntity
        {
            Id = tournamentId,
            Name = "Preflight cup",
            Slug = Guid.NewGuid().ToString("N")[..12],
            Visibility = Visibility.PRIVATE,
            OwnerId = ownerId,
            Rounds = JsonDefaults.Serialize(Array.Empty<TournamentRound>()),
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
            Label = "Trận 1",
            Status = MatchStatus.UPCOMING,
            Players = JsonDefaults.Serialize(new List<Seat>
            {
                new() { Kind = "user", UserId = firstSeatId.ToString(), Seed = 1 },
                new() { Kind = "user", UserId = secondSeatId.ToString(), Seed = 2 }
            }),
            RoundConfigs = JsonDefaults.Serialize(new Dictionary<string, RoundConfig>()),
            Questions = JsonDefaults.Serialize(Enumerable.Range(0, questionCount).Select(_ => Question()).ToList()),
            CreatedAt = now,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        db.MatchVoices.Add(new MatchVoiceEntity
        {
            MatchId = matchId,
            UserId = firstSeatId,
            MicOn = true,
            Deafen = false,
            UpdatedAt = now
        });
        await db.SaveChangesAsync();

        return new Seeded(ownerId, tournamentId, matchId, firstSeatId, secondSeatId);
    }

    private static async Task CleanupAsync(AOCDbContext db, Seeded seeded)
    {
        db.MatchVoices.RemoveRange(db.MatchVoices.Where(v => v.MatchId == seeded.MatchId));
        await db.SaveChangesAsync();
        db.Matches.RemoveRange(db.Matches.Where(m => m.Id == seeded.MatchId));
        await db.SaveChangesAsync();
        db.Tournaments.RemoveRange(db.Tournaments.Where(t => t.Id == seeded.TournamentId));
        await db.SaveChangesAsync();
        db.Users.RemoveRange(db.Users.Where(u =>
            u.Id == seeded.OwnerId || u.Id == seeded.FirstSeatId || u.Id == seeded.SecondSeatId));
        await db.SaveChangesAsync();
    }

    [DbFact]
    public async Task Seats_joined_with_camera_and_mic_are_reported_from_the_room()
    {
        var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db, questionCount: 1);
        var previousList = MediaStorage.ObjectList;
        var previousRoom = PreflightService.RoomParticipants;
        MediaStorage.ObjectList = (_, _) => Task.FromResult(new List<MediaStorage.StoredObjectInfo>());
        PreflightService.RoomParticipants = (room, _) => Task.FromResult(new List<PreflightParticipant>
        {
            new(seeded.FirstSeatId.ToString(), Camera: true, Mic: true)
        });
        try
        {
            var report = await new PreflightService(db).CheckAsync(seeded.MatchId, CancellationToken.None);

            Assert.True(report.Ok);
            var first = report.Seats.Single(s => s.UserId == seeded.FirstSeatId);
            Assert.Equal("An", first.Name);
            Assert.True(first.Connected);
            Assert.True(first.Camera);
            Assert.True(first.Mic);
            Assert.True(first.DiscordLinked);
            Assert.True(first.VoiceReportedOn);

            var second = report.Seats.Single(s => s.UserId == seeded.SecondSeatId);
            Assert.False(second.Connected);
            Assert.False(second.DiscordLinked);
            Assert.Contains(report.Checks, c => c.Key == "seats" && !c.Ok && !c.Required);
        }
        finally
        {
            MediaStorage.ObjectList = previousList;
            PreflightService.RoomParticipants = previousRoom;
            await CleanupAsync(db, seeded);
        }
    }

    [DbFact]
    public async Task A_match_with_no_assembled_questions_fails_the_required_checks()
    {
        var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db, questionCount: 0);
        var previousList = MediaStorage.ObjectList;
        var previousRoom = PreflightService.RoomParticipants;
        MediaStorage.ObjectList = (_, _) => Task.FromResult(new List<MediaStorage.StoredObjectInfo>());
        PreflightService.RoomParticipants = (_, _) => Task.FromResult(new List<PreflightParticipant>());
        try
        {
            var report = await new PreflightService(db).CheckAsync(seeded.MatchId, CancellationToken.None);

            Assert.False(report.Ok);
            Assert.Contains(report.Checks, c => c.Key == "questions" && !c.Ok && c.Required);
        }
        finally
        {
            MediaStorage.ObjectList = previousList;
            PreflightService.RoomParticipants = previousRoom;
            await CleanupAsync(db, seeded);
        }
    }

    [DbFact]
    public async Task An_unreachable_bucket_fails_the_storage_check()
    {
        var db = AuthTestDb.OpenDb();
        var seeded = await SeedAsync(db, questionCount: 1);
        var previousList = MediaStorage.ObjectList;
        var previousRoom = PreflightService.RoomParticipants;
        MediaStorage.ObjectList = (_, _) => throw new InvalidOperationException("bucket refused");
        PreflightService.RoomParticipants = (_, _) => Task.FromResult(new List<PreflightParticipant>());
        try
        {
            var report = await new PreflightService(db).CheckAsync(seeded.MatchId, CancellationToken.None);

            Assert.False(report.Ok);
            Assert.Contains(report.Checks, c => c.Key == "storage" && !c.Ok && c.Detail.Contains("bucket refused"));
        }
        finally
        {
            MediaStorage.ObjectList = previousList;
            PreflightService.RoomParticipants = previousRoom;
            await CleanupAsync(db, seeded);
        }
    }
}
