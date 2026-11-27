import { useEffect, useState } from "react"
import { urlOf } from "./url-state"
import { readUrlState } from "./url-state"
import type { UrlState } from "./types"

const SEARCH_DEBOUNCE_MS = 350

export interface QuestionFilters {
    state: UrlState
    searchInput: string
    setSearchInput: (value: string) => void
    update: (patch: Partial<UrlState>) => void
    searchNow: () => void
}

/** The list's filters live in the URL; changing any of them restarts at page 1. */
export function useQuestionFilters(): QuestionFilters {
    const [state, setState] = useState<UrlState>(() => readUrlState())
    const [searchInput, setSearchInput] = useState(() => state.search)

    const update = (patch: Partial<UrlState>) =>
        setState((current) => {
            const next = { ...current, ...patch }
            if (!("page" in patch)) next.page = 1
            return next
        })

    useEffect(() => {
        if (searchInput.trim() === state.search) return
        const timer = setTimeout(() => update({ search: searchInput.trim() }), SEARCH_DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [searchInput, state.search])

    useEffect(() => {
        window.history.replaceState(null, "", urlOf(state))
    }, [state])

    return {
        state,
        searchInput,
        setSearchInput,
        update,
        searchNow: () => update({ search: searchInput.trim() }),
    }
}
