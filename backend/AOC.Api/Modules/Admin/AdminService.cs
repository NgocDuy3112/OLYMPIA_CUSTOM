using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using AOC.Api.Http;
using AOC.Api.Shared;
using AOC.Infrastructure.Auth;
using AOC.Infrastructure.Configuration;
using AOC.Infrastructure.Data;
using AOC.Infrastructure.Data.Entities;

namespace AOC.Api.Modules.Admin;

public sealed class AdminService(AOCDbContext db, SessionTokens tokens)
{
    /// <summary>
    /// The operator floor, as an alias so callers keep one name — the value itself lives in
    /// <see cref="PlayerProfileRules.PasswordMin"/> (player 8 / operator 12, design-review Q2).
    /// </summary>
    public static readonly int MinPasswordLength = PlayerProfileRules.PasswordMin(Surface.PORTAL);

    private static readonly Regex UsernamePattern = new("^[a-zA-Z0-9._-]{3,50}$", RegexOptions.Compiled);

    public sealed record PublicOperator(
        Guid Id, string Username, string DisplayName, UserRole Role, DateTime? DisabledAt,
        DateTime CreatedAt, string? Email);

    public sealed record CreatedOperator(Guid OperatorId, string Username, string InviteToken);

    public sealed record InviteAccepted(bool Ok, string Username);

    public async Task<List<PublicOperator>> ListOperatorsAsync()
    {
        var rows = await db.Users.AsNoTracking()
            .Where(u => u.Role == UserRole.OPERATOR || u.Role == UserRole.ADMIN)
            .Select(u => new { u.Id, u.Username, u.DisplayName, u.Role, u.DisabledAt, u.CreatedAt, u.Email })
            .ToListAsync();
        return rows.Select(u => new PublicOperator(
            u.Id, u.Username, u.DisplayName, u.Role, u.DisabledAt, u.CreatedAt, u.Email)).ToList();
    }

    public async Task<PublicOperator> RequireOperatorAsync(Guid userId)
    {
        var row = await db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.Role == UserRole.OPERATOR)
            ?? throw ApiException.NotFound($"no operator {userId}");
        return new PublicOperator(
            row.Id, row.Username, row.DisplayName, row.Role, row.DisabledAt, row.CreatedAt, row.Email);
    }

    public async Task<CreatedOperator> CreateOperatorAsync(JsonElement body)
    {
        var username = Validate.RequiredString(body, "username", minLength: 3, maxLength: 50,
            pattern: UsernamePattern);
        var displayName = Validate.OptionalString(body, "displayName", minLength: 1, maxLength: 100);

        // Q3: an operator needs an address if forgot/reset-password is ever to reach them —
        // that flow looks users up by email and requires a stored password
        // (PasswordResetService). No verification flow exists yet, so this is stored unverified.
        string? email = null;
        if (body.TryGetProperty("email", out var emailEl) && emailEl.ValueKind != JsonValueKind.Null)
        {
            if (emailEl.ValueKind != JsonValueKind.String)
                throw ApiException.BadRequest("/email: Expected string");
            var raw = emailEl.GetString()!;
            if (!string.IsNullOrWhiteSpace(raw))
            {
                email = PlayerProfileRules.NormalizeEmail(raw);
                if (!PlayerProfileRules.EmailOk(email))
                    throw ApiException.BadRequest("/email: String does not match pattern");
            }
        }

        var user = new UserEntity
        {
            Role = UserRole.OPERATOR,
            Username = username,
            DisplayName = displayName ?? username,
            Email = email
        };
        db.Users.Add(user);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: "23505" })
        {
            // Two unique columns can trip here: the username, and the email (users.email_unique).
            if (email is not null)
            {
                var taken = await db.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == email && u.Id != user.Id);
                if (taken is not null)
                    throw ApiException.Conflict("Email này đã thuộc về một tài khoản khác.");
            }
            throw ApiException.Conflict("Username already taken");
        }

        var inviteToken = tokens.SignInvite(
            new InviteToken(user.Id.ToString(), user.TokenVersion, "invite"));

        return new CreatedOperator(user.Id, user.Username, inviteToken);
    }

    /// <summary>
    /// Edits an operator's own fields — the username they sign in with, the name the desk
    /// shows, and the address password recovery looks them up by. Admins are managed as
    /// admins, not through this route, so only OPERATOR rows are targets here.
    /// </summary>
    public async Task<PublicOperator> UpdateOperatorAsync(Guid userId, JsonElement body)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.Role == UserRole.OPERATOR)
            ?? throw ApiException.NotFound($"no operator {userId}");

        if (body.TryGetProperty("username", out var usernameEl) && usernameEl.ValueKind != JsonValueKind.Null)
        {
            var username = Validate.OptionalString(body, "username", minLength: 3, maxLength: 50,
                pattern: UsernamePattern);
            if (username is null)
                throw ApiException.BadRequest("/username: Expected string");
            user.Username = username;
        }

        if (body.TryGetProperty("displayName", out var nameEl) && nameEl.ValueKind != JsonValueKind.Null)
        {
            var displayName = Validate.OptionalString(body, "displayName", minLength: 1, maxLength: 100);
            if (displayName is null)
                throw ApiException.BadRequest("/displayName: Expected string");
            user.DisplayName = displayName;
        }

        if (body.TryGetProperty("email", out var emailEl))
        {
            if (emailEl.ValueKind == JsonValueKind.Null
                || (emailEl.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(emailEl.GetString())))
            {
                user.Email = null;
            }
            else if (emailEl.ValueKind == JsonValueKind.String)
            {
                var email = PlayerProfileRules.NormalizeEmail(emailEl.GetString()!);
                if (!PlayerProfileRules.EmailOk(email))
                    throw ApiException.BadRequest("/email: String does not match pattern");
                user.Email = email;
            }
            else
            {
                throw ApiException.BadRequest("/email: Expected string");
            }
        }

        user.UpdatedAt = DateTime.UtcNow;
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: "23505" })
        {
            if (user.Email is not null)
            {
                var taken = await db.Users.AsNoTracking()
                    .FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == user.Email && u.Id != user.Id);
                if (taken is not null)
                    throw ApiException.Conflict("Email này đã thuộc về một tài khoản khác.");
            }
            throw ApiException.Conflict("Username already taken");
        }

        return new PublicOperator(
            user.Id, user.Username, user.DisplayName, user.Role, user.DisabledAt, user.CreatedAt, user.Email);
    }

    /// <summary>
    /// Removes an operator account for good. What they authored stays on the record: the
    /// questions, assembly events and score adjustments they created are re-attributed to
    /// the admin doing the delete. A tournament they own, or any trace of them as a
    /// contestant, refuses the delete — an account that owns a competition cannot vanish
    /// from under it.
    /// </summary>
    public async Task DeleteOperatorAsync(Guid userId, Guid actorId)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.Role == UserRole.OPERATOR)
            ?? throw ApiException.NotFound($"no operator {userId}");

        var owned = await db.Tournaments.CountAsync(t => t.OwnerId == userId);
        if (owned > 0)
            throw ApiException.Conflict(
                $"người vận hành này còn sở hữu {owned} giải đấu — xoá giải trước");

        var played = await db.Answers.AnyAsync(a => a.UserId == userId)
            || await db.MatchEvents.AnyAsync(e => e.UserId == userId)
            || await db.MatchStats.AnyAsync(s => s.UserId == userId)
            || await db.TournamentStandings.AnyAsync(s => s.UserId == userId)
            || await db.ScoreAdjustments.AnyAsync(s => s.UserId == userId);
        if (played)
            throw ApiException.Conflict(
                "người vận hành này có lịch sử thi đấu — hãy khoá tài khoản thay vì xoá");

        await db.QuestionBank.Where(q => q.CreatedBy == userId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(q => q.CreatedBy, actorId));
        await db.MatchAssemblyEvents.Where(e => e.ActorId == userId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(e => e.ActorId, actorId));
        await db.ScoreAdjustments.Where(s => s.CreatedBy == userId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(s => s.CreatedBy, (Guid?)actorId));

        db.Users.Remove(user);
        await db.SaveChangesAsync();
    }

    public async Task<InviteAccepted> AcceptInviteAsync(JsonElement body)
    {
        var token = Validate.RequiredString(body, "token", minLength: 1);
        var password = Validate.RequiredString(body, "password", minLength: 1, maxLength: 256);

        if (password.Length < MinPasswordLength)
            throw ApiException.BadRequest($"Password must be at least {MinPasswordLength} characters");

        InviteToken invite;
        try
        {
            invite = tokens.VerifyInvite(token);
        }
        catch
        {
            throw ApiException.BadRequest("Invite link is invalid or expired");
        }
        if (invite.Purpose != "invite")
            throw ApiException.BadRequest("Invite link is invalid");

        if (!Guid.TryParse(invite.Sub, out var userId))
            throw ApiException.BadRequest("Invite link is invalid or expired");

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId);
        if (user is null || user.DisabledAt is not null)
            throw ApiException.BadRequest("Invite link is invalid or expired");
        if (user.TokenVersion != invite.TokenVersion)
            throw ApiException.BadRequest("Invite link is no longer valid");
        if (user.PasswordHash is not null)
            throw ApiException.Conflict("This invite has already been used");

        user.PasswordHash = await PasswordHasher.HashAsync(password);
        user.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return new InviteAccepted(true, user.Username);
    }
}
