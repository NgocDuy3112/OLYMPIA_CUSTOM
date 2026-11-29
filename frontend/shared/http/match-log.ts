import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { logError } from "@shared/lib/log"
import type { MatchLogItem, MatchLogQuestionRef, MatchLogResponse } from "@shared/wire/match-log"

const DEFAULT_LIMIT = 50

export const matchAuditLogKey = (matchId: string) => ["match-audit-log", matchId] as const

type MatchLogListener = (entry: MatchLogItem) => void

const listeners = new Set<MatchLogListener>()

/**
 * The console stream is owned by `useLive` (one socket per hub — a second one
 * doubles every push), so `match_log` frames are forwarded here and consumers
 * subscribe per mount. The subscription is released on unmount.
 */
export function subscribeMatchLog(listener: MatchLogListener): () => void {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

export function emitMatchLog(entry: unknown): void {
    const parsed = matchLogItemOf(entry)
    if (parsed === null) {
        logError("match-log", entry)
        return
    }
    for (const listener of [...listeners]) listener(parsed)
}

function matchLogItemOf(entry: unknown): MatchLogItem | null {
    if (typeof entry !== "object" || entry === null) return null
    const row = entry as Record<string, unknown>
    if (typeof row.id !== "string" || row.id.length === 0) return null
    if (row.source !== "audit" && row.source !== "match_event") return null
    if (typeof row.action !== "string") return null
    if (typeof row.at !== "string") return null
    if (!nameOrNull(row.actorName) || !nameOrNull(row.targetName)) return null
    if (!questionRefOrNull(row.questionRef)) return null
    return {
        id: row.id,
        source: row.source,
        action: row.action,
        at: row.at,
        actorName: row.actorName as string | null,
        targetName: row.targetName as string | null,
        questionRef: row.questionRef as MatchLogQuestionRef | null,
        details: row.details,
    }
}

function nameOrNull(value: unknown): boolean {
    return value === null || typeof value === "string"
}

function questionRefOrNull(value: unknown): boolean {
    if (value === null) return true
    if (typeof value !== "object") return false
    const ref = value as Record<string, unknown>
    return (
        typeof ref.roundId === "string" &&
        typeof ref.order === "number" &&
        typeof ref.text === "string"
    )
}

export function useMatchAuditLog(matchId: string) {
    const queryClient = useQueryClient()

    const query = useQuery({
        queryKey: matchAuditLogKey(matchId),
        queryFn: () =>
            api<MatchLogResponse>(`/portal/matches/${matchId}/audit-log?limit=${DEFAULT_LIMIT}`),
        enabled: Boolean(matchId),
        staleTime: 0,
        retry: false,
    })

    // Streamed entries prepend into the same cache — deduped by id, never refetched.
    useEffect(() => {
        if (!matchId) return
        return subscribeMatchLog((entry) => {
            queryClient.setQueryData<MatchLogResponse>(matchAuditLogKey(matchId), (page) => {
                if (!page) return page
                if (page.items.some((item) => item.id === entry.id)) return page
                return { ...page, items: [entry, ...page.items] }
            })
        })
    }, [matchId, queryClient])

    return query
}
