import { useQuery } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import type { StandingRow } from "@shared/wire/tournament"

export type { StandingRow }


export interface TournamentRound {
    id: string
    name: string
    order: number
    chart: string
}

export interface Stage {
    id: string
    title: string
    role?: "splitting" | "playoff" | "finale"
    start?: string
    end?: string
}

export interface TournamentFormat {
    competitorsPerMatch: number
}

interface TournamentSummary {
    id: string
    slug: string
    name: string
    current: boolean
    createdAt: string
    start: string | null
    end: string | null
}

export interface TournamentDetail extends TournamentSummary {
    closedAt: string | null
    rounds: TournamentRound[]
    format: TournamentFormat
    stages: Stage[]
    places: number
}

export interface MatchPlayer {
    id: string
    name: string
    seed: number
}

export interface MatchResult {
    id: string
    name: string
    totalScore: number
    rank: number
    roundScores: Record<string, number>
}

export interface Match {
    id: string
    stageId: string
    slot: number | null
    status: "UPCOMING" | "LIVE" | "FINISHED"
    /** Null = not scheduled yet (Q2). */
    scheduledAt: string | null
    round: string
    players: MatchPlayer[]
    results?: MatchResult[]
}

interface Page<T> {
    items: T[]
    total: number
    limit: number
    offset: number
}


const SCHEDULE_LIMIT = "100"

export function useTournamentList() {
    return useQuery({
        queryKey: ["gameplay", "tournaments"],
        queryFn: () =>
            api<{ tournaments: TournamentSummary[] }>("/api/tournaments"),
    })
}

export function useTournament(slug: string) {
    return useQuery({
        queryKey: ["gameplay", "tournament", slug],
        queryFn: () => api<TournamentDetail>(`/api/tournaments/${slug}`),
        enabled: Boolean(slug),
    })
}

export function useSchedule(slug: string) {
    return useQuery({
        queryKey: ["gameplay", "schedule", slug],
        queryFn: () =>
            api<Page<Match>>(
                `/api/tournaments/${slug}/matches?limit=${SCHEDULE_LIMIT}`
            ),
        enabled: Boolean(slug),
    })
}

export function useStandings(slug: string) {
    return useQuery({
        queryKey: ["gameplay", "standings", slug],
        queryFn: () =>
            api<{ rows: StandingRow[] }>(`/api/tournaments/${slug}/standings`),
        enabled: Boolean(slug),
    })
}
