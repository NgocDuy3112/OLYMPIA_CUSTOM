using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using AOC.Api.Modules.Matches;
using AOC.Api.Modules.Tournaments;
using AOC.Api.Shared;
using AOC.Domain.Contracts;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Roster;

public sealed class RosterService(AOCDbContext db, ContestantVoidService voided)
{
    private const string PlaceholderDomain = "@players.invalid";

    public async Task<int> EnrollPlayersAsync(Guid tournamentId, IReadOnlyList<Guid> userIds)
    {
        if (userIds.Count == 0) return 0;

        var existing = await db.TournamentPlayers
            .Where(p => p.TournamentId == tournamentId)
            .Select(p => p.UserId)
            .ToListAsync();
        var present = existing.ToHashSet();
        foreach (var userId in userIds)
        {
            if (present.Contains(userId)) continue;
            db.TournamentPlayers.Add(new TournamentPlayerEntity
            {
                TournamentId = tournamentId,
                UserId = userId
            });
        }
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException error) when (IsUniqueViolation(error))
        {
            db.ChangeTracker.Clear();
            throw new TournamentError(TournamentErrorCode.CONFLICT,
                "one or more players are already enrolled in this tournament");
        }

        return await db.TournamentPlayers.CountAsync(p => p.TournamentId == tournamentId);
    }

    private static bool IsUniqueViolation(DbUpdateException error)
        => error.InnerException is PostgresException { SqlState: "23505" };

    public sealed record PlayerEnrollment(
        string TournamentId,
        string Name,
        bool Current,
        bool Closed);

    public sealed record PlayerAccount(
        string UserId,
        string DisplayName,
        string Username,
        string? Email,
        string? DiscordId,
        List<PlayerEnrollment> Enrollments);

    public async Task<List<PlayerAccount>> ListPlayersAsync()
    {
        var users = await db.Users.AsNoTracking()
            .Where(u => u.Role == UserRole.PLAYER)
            .OrderBy(u => u.DisplayName)
            .ThenBy(u => u.Username)
            .Select(u => new { u.Id, u.DisplayName, u.Username, u.Email, u.DiscordId })
            .ToListAsync();

        var memberships = await db.TournamentPlayers.AsNoTracking()
            .Select(p => new { p.UserId, p.TournamentId })
            .ToListAsync();

        var tournaments = await db.Tournaments.AsNoTracking()
            .Select(t => new { t.Id, t.Name, t.Current, t.ClosedAt })
            .ToListAsync();
        var byId = tournaments.ToDictionary(t => t.Id);

        var idsByUser = memberships
            .Where(m => byId.ContainsKey(m.TournamentId))
            .GroupBy(m => m.UserId)
            .ToDictionary(g => g.Key, g => g.Select(m => m.TournamentId).ToList());

        return users.Select(user =>
        {
            List<Guid> enrolled = idsByUser.TryGetValue(user.Id, out var ids) ? ids : [];
            var enrollments = enrolled
                .Select(id => byId[id])
                .OrderBy(t => t.Current ? 0 : 1)
                .ThenBy(t => t.Name)
                .Select(t => new PlayerEnrollment(
                    t.Id.ToString(), t.Name, t.Current, t.ClosedAt != null))
                .ToList();

            return new PlayerAccount(
                user.Id.ToString(),
                user.DisplayName,
                user.Username ?? "",
                user.Email is not null && !user.Email.EndsWith(PlaceholderDomain) ? user.Email : null,
                user.DiscordId,
                enrollments);
        }).ToList();
    }

    public sealed record EnrolledRow(
        string UserId,
        string DisplayName,
        string Username,
        string? Email,
        string? DiscordId,
        PlayerGroup? Group,
        DateTime EnrolledAt);

    public async Task<List<EnrolledRow>> ListEnrolledAsync(string tournamentId)
    {
        var tid = Guid.Parse(tournamentId);
        var rows = await (
            from tp in db.TournamentPlayers.AsNoTracking()
            join u in db.Users.AsNoTracking() on tp.UserId equals u.Id
            where tp.TournamentId == tid
            select new
            {
                UserId = tp.UserId,
                u.DisplayName,
                u.Username,
                u.Email,
                u.DiscordId,
                tp.Group,
                tp.EnrolledAt
            }
        ).ToListAsync();

        return rows.Select(row => new EnrolledRow(
            row.UserId.ToString(),
            row.DisplayName,
            row.Username,
            row.Email is not null && !row.Email.EndsWith(PlaceholderDomain) ? row.Email : null,
            row.DiscordId,
            row.Group,
            row.EnrolledAt)).ToList();
    }

    public async Task<(string DisplayName, string? Email)> UpdatePlayerAsync(
        string userId, JsonElement edit)
    {
        var uid = Guid.Parse(userId);
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == uid)
            ?? throw new TournamentError(TournamentErrorCode.NOT_FOUND, "no such account");

        if (edit.TryGetProperty("discordId", out var discordEl))
        {
            user.DiscordId = discordEl.ValueKind switch
            {
                JsonValueKind.Null => null,
                JsonValueKind.String => PlayerProfileRules.NormalizeDiscordId(discordEl.GetString()),
                _ => throw new TournamentError(TournamentErrorCode.VALIDATION, "discordId must be a string")
            };
        }

        if (edit.TryGetProperty("displayName", out var nameEl) && nameEl.ValueKind == JsonValueKind.String)
        {
            var name = nameEl.GetString()!.Trim();
            if (name.Length < PlayerProfileRules.DisplayNameMin)
                throw new TournamentError(TournamentErrorCode.VALIDATION, "a player needs a display name");
            if (name.Length > PlayerProfileRules.DisplayNameMax)
                throw new TournamentError(TournamentErrorCode.VALIDATION,
                    $"a display name is at most {PlayerProfileRules.DisplayNameMax} characters");
            user.DisplayName = name;
        }

        if (edit.TryGetProperty("email", out var emailEl))
        {
            if (emailEl.ValueKind == JsonValueKind.Null
                || (emailEl.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(emailEl.GetString())))
            {
                user.Email = null;
            }
            else if (emailEl.ValueKind == JsonValueKind.String)
            {
                var address = PlayerProfileRules.NormalizeEmail(emailEl.GetString()!);
                if (!PlayerProfileRules.EmailOk(address))
                    throw new TournamentError(TournamentErrorCode.VALIDATION,
                        $"\"{emailEl.GetString()}\" does not look like an email address");
                var owner = await db.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u => u.Email == address);
                if (owner is not null && owner.Id != uid)
                    throw new TournamentError(TournamentErrorCode.CONFLICT,
                        $"\"{address}\" already belongs to {owner.DisplayName} — that address links one Google account only",
                        [owner.Id.ToString(), owner.DisplayName]);
                user.Email = address;
            }
        }

        user.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        string? emailOut = null;
        if (user.Email is not null && !user.Email.EndsWith(PlaceholderDomain))
        {
            emailOut = user.Email;
        }
        return (user.DisplayName, emailOut);
    }

    /// <summary>
    /// Removing a contestant is a roster action, not an erasure: their answers, stats and
    /// adjustments stay on the record, and the seats they hold in matches that have not
    /// started are released with them. A live or finished match keeps its snapshot —
    /// taking a seat out of a match already under way would rewrite what was played.
    /// </summary>
    public async Task<ContestantVoidService.VoidReport> RemoveContestantAsync(string tournamentId, string userId)
    {
        var tid = Guid.Parse(tournamentId);
        var uid = Guid.Parse(userId);
        if (await EnrolledRowAsync(tid, uid) is null)
            throw new TournamentError(TournamentErrorCode.NOT_ENROLLED,
                "this player is not enrolled in the tournament");

        await ReleaseUpcomingSeatsAsync(tid, uid);

        var row = await db.TournamentPlayers
            .FirstOrDefaultAsync(p => p.TournamentId == tid && p.UserId == uid);
        if (row is not null)
        {
            db.TournamentPlayers.Remove(row);
            await db.SaveChangesAsync();
        }

        var report = await voided.VoidAsync(tid, uid);
        await voided.RecomputeAsync([tid]);
        return report;
    }

    /// <summary>
    /// Erasing a contestant is not the same action as taking them off a roster: the account
    /// row goes, and every row that names it goes with it (the foreign keys to <c>users</c>
    /// cascade since migration 0043). Only a contestant account can be erased this way — an
    /// operator is deactivated, never deleted, because questions, tournaments and audit rows
    /// hang off them. Returns who was erased, for the audit trail that survives them.
    /// </summary>
    public async Task<(string UserId, string DisplayName, ContestantVoidService.VoidReport Voided)> DeletePlayerAsync(string userId)
    {
        var uid = Guid.Parse(userId);
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == uid)
            ?? throw new TournamentError(TournamentErrorCode.NOT_FOUND, "no such account");
        if (user.Role != UserRole.PLAYER)
            throw new TournamentError(TournamentErrorCode.VALIDATION,
                "only a contestant account can be erased");

        var erased = (user.Id.ToString(), user.DisplayName);

        await ReleaseUpcomingSeatsAsync(null, uid);
        var enrolledIn = await db.TournamentPlayers.AsNoTracking()
            .Where(p => p.UserId == uid)
            .Select(p => p.TournamentId)
            .ToListAsync();
        var voidedReport = await voided.VoidAsync(null, uid);

        db.Users.Remove(user);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException { SqlState: "23503" })
        {
            db.ChangeTracker.Clear();
            throw new TournamentError(TournamentErrorCode.CONFLICT,
                "this contestant still owns rows the delete cannot cascade — erase those first");
        }

        await voided.RecomputeAsync(enrolledIn.Concat(voidedReport.TournamentIds));
        return (erased.Item1, erased.Item2, voidedReport);
    }

    /// <summary>
    /// Drops a seat out of the jsonb seat list of every unplayed match — all of them, or the
    /// matches of one tournament. A live or finished match keeps its snapshot: taking a seat
    /// out of a match under way would rewrite what was played.
    /// </summary>
    private async Task ReleaseUpcomingSeatsAsync(Guid? tournamentId, Guid userId)
    {
        var needle = JsonSerializer.Serialize(new[] { new { userId = userId.ToString() } });
        var id = userId.ToString();
        await db.Database.ExecuteSqlAsync($"""
            UPDATE matches
               SET players = COALESCE((
                       SELECT jsonb_agg(elem ORDER BY ord)
                         FROM jsonb_array_elements(players) WITH ORDINALITY AS t(elem, ord)
                        WHERE t.elem ->> 'userId' <> {id}
                   ), '[]'::jsonb),
                   updated_at = now()
             WHERE status = 'UPCOMING'
               AND players @> {needle}::jsonb
               AND ({tournamentId}::uuid IS NULL OR tournament_id = {tournamentId})
            """);
    }

    public async Task<bool> AssignGroupAsync(string tournamentId, string userId, PlayerGroup? group)
    {
        var row = await db.TournamentPlayers
            .FirstOrDefaultAsync(p => p.TournamentId == Guid.Parse(tournamentId)
                && p.UserId == Guid.Parse(userId));
        if (row is null) return false;

        row.Group = group;

        await db.SaveChangesAsync();
        return true;
    }

    private Task<TournamentPlayerEntity?> EnrolledRowAsync(Guid tournamentId, Guid userId)
        => db.TournamentPlayers.AsNoTracking()
            .FirstOrDefaultAsync(p => p.TournamentId == tournamentId && p.UserId == userId);
}

