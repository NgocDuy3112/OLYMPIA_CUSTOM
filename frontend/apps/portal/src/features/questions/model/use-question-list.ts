import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { listParams } from "./url-state"
import type { Paged, UrlState } from "./types"

export function useQuestionList(state: UrlState) {
    const list = useQuery({
        queryKey: ["questions", listParams(state).toString()],
        queryFn: () => api<Paged>(`/portal/questions?${listParams(state).toString()}`),
        placeholderData: keepPreviousData,
    })

    const countFilters = JSON.stringify({ status: state.status, search: state.search })
    const counts = useQuery({
        queryKey: ["bucket-counts", countFilters],
        queryFn: () => {
            const params = new URLSearchParams()
            if (state.status !== "ALL") params.set("status", state.status)
            if (state.search) params.set("search", state.search)
            const qs = params.toString()
            let qsSuffix = ""
            if (qs) qsSuffix = `?${qs}`
            return api<Record<string, number>>(`/portal/questions/bucket-counts${qsSuffix}`)
        },
        placeholderData: keepPreviousData,
        staleTime: 15_000,
    })

    return { list, counts }
}
