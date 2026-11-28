/**
 * The session user, one shape for both surfaces (design-review §2.2):
 * `GET /portal/auth/me` (operator/admin) and `GET /api/auth/me` (player) answer the
 * same record — `AOC.Api/Shared/PublicUser`, built by the single `PublicUsers.Of`.
 *
 * The hooks stay per app (`apps/portal/src/lib/session.ts` vs `@shared/session`)
 * because each surface has its own cookie and its own URL; only the type and the
 * query key are shared, so the two declarations cannot drift.
 */
export interface Me {
    id: string
    username: string | null
    displayName: string
    role: "ADMIN" | "OPERATOR" | "PLAYER"
    emailVerified: boolean
    totpEnabled: boolean
    avatarUrl: string | null
    /**
     * Additive contract fields (design-review §2.2). Optional on purpose: a response
     * from an older server — or a test stub — must still type-check, and neither
     * surface may branch on them until they land everywhere.
     */
    email?: string | null
    hasPassword?: boolean
    discordId?: string | null
}

/**
 * One key per app: the portal queries `/portal/auth/me`, the gameplay app
 * `/api/auth/me`; both cache under `["me"]`, so invalidating either refetches it.
 */
export const ME_QUERY_KEY = ["me"] as const
