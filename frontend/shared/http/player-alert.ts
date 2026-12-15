import { logError } from "@shared/lib/log"

export interface PlayerAlert {
    userId: string
    name: string
    kind: string
    state: string | null
    at: string
    questionId: string | null
}

export function playerAlertText(alert: PlayerAlert): string {
    if (alert.kind === "visibility" && alert.state === "hidden") return "chuyển tab khỏi trang thi"
    if (alert.kind === "visibility") return "quay lại trang thi"
    if (alert.kind === "ws_close") return "mất kết nối với máy thi"
    if (alert.kind === "ws_open") return "đã kết nối lại"
    return alert.kind
}

type PlayerAlertListener = (alert: PlayerAlert) => void

const listeners = new Set<PlayerAlertListener>()

export function subscribePlayerAlert(listener: PlayerAlertListener): () => void {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

export function emitPlayerAlert(raw: unknown): void {
    const alert = playerAlertOf(raw)
    if (alert === null) {
        logError("player-alert", raw)
        return
    }
    for (const listener of [...listeners]) listener(alert)
}

function playerAlertOf(raw: unknown): PlayerAlert | null {
    if (typeof raw !== "object" || raw === null) return null
    const row = raw as Record<string, unknown>
    if (typeof row.userId !== "string" || row.userId.length === 0) return null
    if (typeof row.name !== "string" || row.name.length === 0) return null
    if (typeof row.kind !== "string" || row.kind.length === 0) return null
    if (typeof row.at !== "string" || row.at.length === 0) return null
    const state = row.state === undefined || row.state === null ? null : row.state
    if (state !== null && typeof state !== "string") return null
    const questionId = row.questionId === undefined || row.questionId === null ? null : row.questionId
    if (questionId !== null && typeof questionId !== "string") return null
    return { userId: row.userId, name: row.name, kind: row.kind, state, at: row.at, questionId }
}
