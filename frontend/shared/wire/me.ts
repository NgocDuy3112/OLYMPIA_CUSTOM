export interface Me {
    id: string
    username: string | null
    displayName: string
    role: "ADMIN" | "OPERATOR" | "PLAYER"
    emailVerified: boolean
    totpEnabled: boolean
    avatarUrl: string | null
    email?: string | null
    hasPassword?: boolean
    discordId?: string | null
}

export const ME_QUERY_KEY = ["me"] as const
