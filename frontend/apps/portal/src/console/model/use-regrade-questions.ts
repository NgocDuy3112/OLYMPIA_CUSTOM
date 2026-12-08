import { useQuery } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import type { MatchQuestion } from "@shared/wire/questions"
import type { MatchDetail } from "@shared/wire/tournament"

export function useRegradeQuestions(tournamentId: string, matchId: string, enabled: boolean) {
    const query = useQuery({
        queryKey: ["match-detail", tournamentId, matchId],
        queryFn: () => api<MatchDetail>(`/portal/tournaments/${tournamentId}/matches/${matchId}`),
        enabled: enabled && Boolean(tournamentId && matchId),
        staleTime: 30_000,
    })

    const questions: MatchQuestion[] = query.data?.questions ?? []
    let error: string | null = null
    if (query.isError) error = errorMessage(query.error)

    return { questions, pending: query.isPending, error }
}
