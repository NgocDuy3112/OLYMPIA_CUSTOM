import { useQuery } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import type { QuestionUsageRow } from "./usage"

interface QuestionUsagePage {
    items: QuestionUsageRow[]
}

/**
 * Which of this match's questions have already been on stage. The live writer records them as
 * they open; a match played before that existed is backfilled from answers and pick events, so
 * an old row can only promise "someone played it", not "the operator opened it".
 */
export function useQuestionUsage(tournamentId: string, matchId: string, enabled: boolean) {
    return useQuery({
        queryKey: ["question-usage", "match", matchId],
        queryFn: () =>
            api<QuestionUsagePage>(
                `/portal/tournaments/${tournamentId}/matches/${matchId}/question-usage`
            ),
        enabled: enabled && Boolean(tournamentId && matchId),
        staleTime: 15_000,
    })
}
