import type { ReactNode } from "react"

/**
 * The slice of `Me` this page reads. Deliberately structural and partially
 * optional: `email` / `discordId` / `hasPassword` land on the shared `Me` in a
 * parallel change, so this module must compile (and degrade gracefully) both
 * before and after they arrive — never by casting the response.
 */
export interface SettingsMe {
    displayName: string
    avatarUrl: string | null
    emailVerified: boolean
    email?: string | null
    discordId?: string | null
    hasPassword?: boolean
}

/**
 * Body of `PATCH /api/auth/profile` (design-player-settings §3.2b).
 * At least one key; `discordId: null` clears, `displayName` is trimmed 1..100,
 * `avatarUrl` only ever carries a URL minted by the upload endpoint.
 */
export interface ProfilePatch {
    displayName?: string
    discordId?: string | null
    avatarUrl?: string | null
}

/**
 * One block of the settings page. The page owns the `Me` query and hands the
 * value down, so a section never re-fetches; a future "Thống kê cá nhân"
 * section is one more entry in `playerSettingsSections` and nothing else.
 */
export interface SettingsSection {
    id: string
    title: string
    render: (me: SettingsMe) => ReactNode
}
