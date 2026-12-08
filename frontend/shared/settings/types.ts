import type { ReactNode } from "react"

export interface SettingsMe {
    displayName: string
    avatarUrl: string | null
    emailVerified: boolean
    email?: string | null
    discordId?: string | null
    hasPassword?: boolean
}

export interface ProfilePatch {
    displayName?: string
    discordId?: string | null
    avatarUrl?: string | null
}

export interface SettingsSection {
    id: string
    title: string
    render: (me: SettingsMe) => ReactNode
}
