import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { invalidateQuestionAssignments } from "@/features/questions/model/invalidate"
import { queryKeys } from "@shared/http/keys"
import { api } from "@shared/lib/api"
import type { Tournament, TournamentRound } from "@/lib/tournaments"
import type {
    ContestantRow,
    MatchAssemblyEvent,
    MatchDetail,
    MatchSeat,
    MatchSummary,
    StandingRow,
} from "@shared/wire/tournament"

export { useEnrolled } from "@shared/http/tournament"

export type {
    ContestantRow,
    MatchAssemblyEvent,
    MatchDetail,
    MatchSeat,
    MatchSummary,
    StandingRow,
}

interface TurnConfig {
    id: string
    mode: "oral" | "text"
    delivery: "sequential" | "batch" | "pick"
    timeBudgetSeconds?: number
    timeLimitSeconds?: number
    buzzWindowSeconds?: number
    pickCount?: number
    hintCount?: number
    questionCount?: number
}

type ScoringRule =
    | { template: "constant"; points: number }
    | {
        template: "keyword_derived"
        initial: number
        dropPerHint: number
        floor?: number
        incorrect: 0
    }
    | {
        template: "rank_multiplier"
        bands: Array<{ untilSec: number; points: number }>
        multipliers?: number[]
        ladderTop: number
        incorrect: 0
        timeBasis: "first" | "final"
    }
    | {
        template: "outcome_multipliers"
        correct: number
        incorrect: number
        powers: { star: { correct: number; incorrect: number } }
    }

export interface RoundConfig {
    allowedKinds: Array<"TEXT" | "KEYWORD">
    scoring: ScoringRule
    turns: TurnConfig[]
}

export interface TournamentDetail extends Tournament {
    roundRules: Record<string, RoundConfig> | null
    places: number
}

export function useTournament(tournamentId: string) {
    return useQuery({
        queryKey: ["tournament", tournamentId],
        queryFn: () =>
            api<TournamentDetail>(`/portal/tournaments/${tournamentId}`),
        enabled: Boolean(tournamentId),
    })
}

export function useUpdateTournament(tournamentId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (patch: Partial<Pick<TournamentDetail, "roundRules" | "stages" | "discordGuildId">> & { rounds?: TournamentRound[] }) =>
            api<TournamentDetail>(`/portal/tournaments/${tournamentId}`, {
                method: "PATCH",
                body: JSON.stringify(patch),
            }),
        onSuccess: (tournament) => {
            queryClient.setQueryData(["tournament", tournamentId], tournament)
            void queryClient.invalidateQueries({ queryKey: ["tournaments"] })
        },
    })
}


export function useMatches(
    tournamentId: string,
    options: { watchController?: boolean } = {}
) {
    return useQuery({
        queryKey: ["matches", tournamentId],
        queryFn: () =>
            api<{ items: MatchSummary[]; total: number }>(
                `/portal/tournaments/${tournamentId}/matches?limit=100`
            ),
        enabled: Boolean(tournamentId),
        refetchInterval: options.watchController === true ? 15_000 : false,
    })
}

export interface AssemblyEntry {
    roundId: string
    turnId: string
    sourceId: string
    position?: number
}

export function useCreateMatch(tournamentId: string) {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (input: {
            label: string
            stageId: string
            scheduledAt: string
            playerIds: string[]
            questions?: AssemblyEntry[]
        }) =>
            api<MatchSummary>(`/portal/tournaments/${tournamentId}/matches`, {
                method: "POST",
                body: JSON.stringify({
                    kind: "STANDARD",
                    stageId: input.stageId,
                    label: input.label,
                    scheduledAt: input.scheduledAt,
                    players: input.playerIds.map((userId, seat) => ({
                        kind: "user",
                        userId,
                        seed: seat + 1,
                    })),
                    questions: input.questions,
                }),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
        },
    })
}

export function useUpdateMatch(tournamentId: string) {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (input: { matchId: string; label?: string; seats?: MatchSeat[] }) => {
            const body: { label?: string; players?: MatchSeat[] } = {}
            if (input.label !== undefined) body.label = input.label
            if (input.seats !== undefined) body.players = input.seats
            return api<MatchSummary>(`/portal/tournaments/${tournamentId}/matches/${input.matchId}`, {
                method: "PATCH",
                body: JSON.stringify(body),
            })
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
            void queryClient.invalidateQueries({ queryKey: ["match-detail", tournamentId] })
        },
    })
}

export function useSetMatchResults(tournamentId: string) {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (input: { matchId: string; totals: Array<{ userId: string; score: number }> }) =>
            api(`/portal/tournaments/${tournamentId}/matches/${input.matchId}/results`, {
                method: "POST",
                body: JSON.stringify({ totals: input.totals }),
            }),
        onSuccess: (_data, input) => {
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
            void queryClient.invalidateQueries({ queryKey: ["standings", tournamentId] })
            void queryClient.invalidateQueries({ queryKey: ["match-results", tournamentId, input.matchId] })
        },
    })
}

export interface StoredResult {
    kind: string
    userId: string
    totalScore: number
    rank: number
    roundScores: Record<string, number>
}

/** The totals a match was closed with — the starting point for correcting them. */
export function useMatchResults(tournamentId: string, matchId: string, enabled: boolean) {
    return useQuery({
        queryKey: ["match-results", tournamentId, matchId],
        queryFn: () =>
            api<{ items: StoredResult[] }>(
                `/portal/tournaments/${tournamentId}/matches/${matchId}/results`
            ),
        enabled: enabled && Boolean(tournamentId && matchId),
        staleTime: 10_000,
    })
}

export function useTransitionMatch(tournamentId: string) {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (input: { matchId: string; status: "UPCOMING" | "LIVE" | "FINISHED" }) =>
            api<{ id: string; status: string }>(
                `/portal/tournaments/${tournamentId}/matches/${input.matchId}/status`,
                { method: "PATCH", body: JSON.stringify({ status: input.status }) }
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
        },
    })
}


export function useStandings(tournamentId: string) {
    return useQuery({
        queryKey: ["standings", tournamentId],
        queryFn: () =>
            api<{ rows: StandingRow[] }>(
                `/portal/tournaments/${tournamentId}/standings`
            ),
        enabled: Boolean(tournamentId),
    })
}

export function useRecomputeStandings(tournamentId: string) {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: () =>
            api<{ rows: StandingRow[] }>(
                `/portal/tournaments/${tournamentId}/standings/recompute`,
                { method: "POST" }
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["standings", tournamentId] })
        },
    })
}


export interface GroupRow {
    userId: string
    displayName: string
    matchesPlayed: number
    bankedPoints: number
    averages: { phase1: number | null; phase2: number | null; all: number | null }
}

interface GroupTables {
    groups: Array<{ id: "A" | "B"; groupPoints: number; rows: GroupRow[] }>
    unassigned: Array<{ userId: string; displayName: string }>
    wildcard: Array<GroupRow & { avg: number }>
}

export function useGroups(tournamentId: string) {
    return useQuery({
        queryKey: ["groups", tournamentId],
        queryFn: () => api<GroupTables>(`/portal/tournaments/${tournamentId}/groups`),
        enabled: Boolean(tournamentId),
    })
}

export function useAssignGroup(tournamentId: string) {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (placed: { userId: string; group: "A" | "B" | null }) =>
            api<{ userId: string; group: "A" | "B" | null }>(
                `/portal/tournaments/${tournamentId}/players/${placed.userId}/group`,
                { method: "PATCH", body: JSON.stringify({ group: placed.group }) }
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["groups", tournamentId] })
            void queryClient.invalidateQueries({ queryKey: queryKeys.enrolled(tournamentId) })
        },
    })
}


export function useCloseTournament(tournamentId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: () =>
            api<Tournament>(`/portal/tournaments/${tournamentId}/close`, { method: "POST" }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["tournament", tournamentId] })
            void queryClient.invalidateQueries({ queryKey: ["tournaments"] })
        },
    })
}

export function useDeleteTournament(tournamentId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: () =>
            api<void>(`/portal/tournaments/${tournamentId}`, { method: "DELETE" }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["tournaments"] })
        },
    })
}

export function useDeleteMatch(tournamentId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (matchId: string) =>
            api<void>(`/portal/tournaments/${tournamentId}/matches/${matchId}`, {
                method: "DELETE",
            }),
        onSuccess: () => {
            invalidateQuestionAssignments(queryClient)
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
        },
    })
}

export function useEjectSeat(tournamentId: string) {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (seat: { matchId: string; userId: string }) =>
            api<void>(
                `/portal/tournaments/${tournamentId}/matches/${seat.matchId}/players/${seat.userId}`,
                { method: "DELETE" }
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
        },
    })
}



