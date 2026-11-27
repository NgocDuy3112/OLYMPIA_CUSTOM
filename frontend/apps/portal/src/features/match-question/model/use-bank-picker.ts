import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { api, type PageResult } from "@shared/lib/api"
import type { BankRow } from "./types"

const SEARCH_DEBOUNCE_MS = 300

export function useBankPicker({
    tournamentId,
    tabId,
    editable,
}: {
    tournamentId: string
    tabId: string
    editable: boolean
}) {
    const [search, setSearch] = useState("")
    const [debounced, setDebounced] = useState("")

    useEffect(() => {
        const timer = setTimeout(() => setDebounced(search.trim()), SEARCH_DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [search])

    let pickerKind = "TEXT"
    if (tabId === "giai-ma") pickerKind = "KEYWORD"

    const eligible = useQuery({
        queryKey: ["eligible", tournamentId, tabId, pickerKind, debounced],
        queryFn: () => {
            const params = new URLSearchParams({
                kinds: pickerKind,
                bucket: tabId,
                limit: "200",
                offset: "0",
            })
            if (debounced) params.set("search", debounced)
            return api<PageResult<BankRow>>(
                `/portal/tournaments/${tournamentId}/eligible-questions?${params.toString()}`
            )
        },
        enabled: editable,
        staleTime: 10_000,
    })

    return {
        search,
        setSearch,
        eligible,
        pickerRows: eligible.data?.items ?? [],
    }
}
