import type { MatchQuestion } from "./questions"

export type MatchStatus = "UPCOMING" | "LIVE" | "FINISHED"

export type MatchKind = "STANDARD"

export interface MatchSeat {
    kind: "user"
    userId: string
    seed: number
}

export interface MatchSummary {
    id: string
    stageId: string
    slot: number | null
    label: string
    status: MatchStatus
    /** Null = not scheduled yet (Q2): the match exists, nobody has set a time. */
    scheduledAt: string | null
    players: MatchSeat[]
    questions: MatchQuestion[]
    assemblyRevision: number
    assembledAt: string | null
    /** The desk holding the controller lease — null when nobody has claimed the match. */
    controllerId: string | null
    controllerName: string | null
    /** False once the holder stopped beating (90 s), so the button can light up again. */
    controllerActive: boolean
}

export interface MatchAssemblyEvent {
    id: string
    matchId: string
    revision: number
    actorId: string
    mode: string
    addedCount: number
    removedCount: number
    sourceIds: string[]
    at: string
}

/**
 * `matches.discord` — per-match Discord wiring (`AOC.Domain.Contracts.MatchDiscord`).
 * The three channel ids are what the operator sets on the match page; the two message ids
 * are written by the bot only, so the form round-trips them untouched.
 */
export interface MatchDiscord {
    announcementChannelId?: string | null
    announcementMessageId?: string | null
    liveBoardMessageId?: string | null
    lobbyChannelId?: string | null
    boothChannelId?: string | null
}

export interface MatchDetail {
    id: string
    tournamentId: string
    stageId: string
    scheduledAt: string | null
    label: string
    status: MatchStatus
    kind: MatchKind
    slot: number | null
    players: MatchSeat[]
    roundConfigs: Record<string, unknown>
    questions: MatchQuestion[]
    assemblyRevision: number
    assembledAt: string | null
    controllerId: string | null
    controllerHeartbeatAt: string | null
    live: unknown
    discord: MatchDiscord | null
    createdAt: string
    updatedAt: string
    assemblyEvents: MatchAssemblyEvent[]
}

export interface StandingRow {
    userId: string
    displayName: string
    place: number | null
    matchesPlayed: number
    stageId: string | null
    stageTitle: string | null
    slot: number | null
}

export interface ContestantRow {
    userId: string
    displayName: string
    username: string
    email: string | null
    discordId: string | null
    group: "A" | "B" | null
    enrolledAt: string
}

export interface RoomCode {
    matchId: string
    code: string
    expiresAt: string
}
