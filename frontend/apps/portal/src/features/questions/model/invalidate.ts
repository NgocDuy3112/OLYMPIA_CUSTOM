import type { QueryClient } from "@tanstack/react-query"

/** The bank list, its tab counts and the keyword hints: one write to a question moves all three. */
export function invalidateBank(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ["questions"] })
    void queryClient.invalidateQueries({ queryKey: ["bucket-counts"] })
    void queryClient.invalidateQueries({ queryKey: ["keyword-hints"] })
}

/**
 * Which match a question sits in — the "Trận đã gán" chips on the bank rows, and the usage
 * probe the assign dialog reads. Both go stale the moment a match's assembly changes, and
 * they are what tells the desk the assignment they just made actually happened.
 */
export function invalidateQuestionAssignments(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ["questions"] })
    void queryClient.invalidateQueries({ queryKey: ["question-usage"] })
}
