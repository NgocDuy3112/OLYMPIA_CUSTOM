import { useQuery } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import type { PlayerLogRow } from "./model"

export interface PlayerLogFilters {
    userId?: string | null
    questionId?: string | null
    limit?: number
}

/**
 * The contestant's own trace for a match. Polls while the match is live so the desk can watch a
 * seat as it plays; a finished match reads once.
 */
export function usePlayerLog(
    tournamentId: string,
    matchId: string,
    filters: PlayerLogFilters,
    live: boolean
) {
    const params = new URLSearchParams()
    if (filters.userId) params.set("userId", filters.userId)
    if (filters.questionId) params.set("questionId", filters.questionId)
    if (filters.limit) params.set("limit", String(filters.limit))
    const query = params.toString()

    return useQuery({
        queryKey: ["player-log", matchId, query],
        queryFn: () =>
            api<{ items: PlayerLogRow[] }>(
                `/portal/tournaments/${tournamentId}/matches/${matchId}/player-log${query ? `?${query}` : ""}`
            ),
        enabled: Boolean(tournamentId && matchId),
        refetchInterval: live ? 3_000 : false,
        staleTime: 0,
    })
}
