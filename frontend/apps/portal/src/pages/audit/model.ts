import { useState } from "react"
import type { AuditEventRow } from "@shared/wire/audit"
import type { AuditListParams } from "@shared/http/audit"
import { useDebouncedValue } from "@/lib/use-debounced-value"

export const PAGE_SIZE = 50

export interface AuditFilterInput {
    searchInput: string
    action: string
    from: string
    to: string
}

const EMPTY_INPUT: AuditFilterInput = { searchInput: "", action: "", from: "", to: "" }

const dayStart = (date: string): string => new Date(`${date}T00:00:00Z`).toISOString()

const dayEnd = (date: string): string => new Date(`${date}T23:59:59.999Z`).toISOString()

function paramsOf(input: AuditFilterInput, search: string, offset: number): AuditListParams {
    const params: AuditListParams = { limit: PAGE_SIZE, offset }
    if (search) params.q = search
    if (input.action) params.action = input.action
    if (input.from) params.from = dayStart(input.from)
    if (input.to) params.to = dayEnd(input.to)
    return params
}

function isFiltering(params: AuditListParams): boolean {
    return params.q !== undefined
        || params.action !== undefined
        || params.from !== undefined
        || params.to !== undefined
}

export interface AuditFilters {
    input: AuditFilterInput
    params: AuditListParams
    offset: number
    filtering: boolean
    canGoBack: boolean
    canGoForward: (total: number) => boolean
    rangeText: (total: number) => string
    setSearch: (value: string) => void
    setAction: (value: string) => void
    setFrom: (value: string) => void
    setTo: (value: string) => void
    clear: () => void
    previousPage: () => void
    nextPage: () => void
}

/** Every filter change restarts the list at page 1 — the offset is part of the same filter state. */
export function useAuditFilters(): AuditFilters {
    const [input, setInput] = useState<AuditFilterInput>(EMPTY_INPUT)
    const [offset, setOffset] = useState(0)
    const search = useDebouncedValue(input.searchInput)

    const params = paramsOf(input, search, offset)

    const edit = (patch: Partial<AuditFilterInput>) => {
        setInput((current) => ({ ...current, ...patch }))
        setOffset(0)
    }

    return {
        input,
        params,
        offset,
        filtering: isFiltering(params),
        canGoBack: offset > 0,
        canGoForward: (total) => offset + PAGE_SIZE < total,
        rangeText: (total) => {
            if (total === 0) return "Nothing yet"
            const first = offset + 1
            return `${first}–${Math.min(offset + PAGE_SIZE, total)} of ${total}`
        },
        setSearch: (value) => edit({ searchInput: value }),
        setAction: (value) => edit({ action: value }),
        setFrom: (value) => edit({ from: value }),
        setTo: (value) => edit({ to: value }),
        clear: () => {
            setInput(EMPTY_INPUT)
            setOffset(0)
        },
        previousPage: () => setOffset((current) => Math.max(0, current - PAGE_SIZE)),
        nextPage: () => setOffset((current) => current + PAGE_SIZE),
    }
}

export interface AuditRows {
    expandedIds: string[]
    copiedId: string | null
    toggle: (id: string) => void
    copy: (row: AuditEventRow) => void
}

const COPY_FLASH_MS = 1_500

export function useAuditRows(): AuditRows {
    const [expandedIds, setExpandedIds] = useState<string[]>([])
    const [copiedId, setCopiedId] = useState<string | null>(null)

    const toggle = (id: string) =>
        setExpandedIds((current) => {
            if (current.includes(id)) return current.filter((rowId) => rowId !== id)
            return [...current, id]
        })

    const copy = (row: AuditEventRow) => {
        void navigator.clipboard.writeText(JSON.stringify(row.details, null, 2))
        setCopiedId(row.id)
        window.setTimeout(() => {
            setCopiedId((current) => (current === row.id ? null : current))
        }, COPY_FLASH_MS)
    }

    return { expandedIds, copiedId, toggle, copy }
}

export const shortId = (id: string | null): string => {
    if (!id) return "—"
    return id.slice(0, 8)
}

export const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
})
