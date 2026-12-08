import type { QueryClient } from "@tanstack/react-query"

export function invalidateBank(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ["questions"] })
    void queryClient.invalidateQueries({ queryKey: ["bucket-counts"] })
    void queryClient.invalidateQueries({ queryKey: ["keyword-hints"] })
}

export function invalidateQuestionAssignments(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ["questions"] })
    void queryClient.invalidateQueries({ queryKey: ["question-usage"] })
}
