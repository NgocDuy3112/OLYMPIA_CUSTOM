import { useEffect, useRef } from "react"
import { api } from "./api"
import { onSocketStatus, type StreamStatus } from "./ws"

export type PlayerEventKind =
    | "draft"
    | "submit"
    | "focus"
    | "blur"
    | "visibility"
    | "click"
    | "ws_open"
    | "ws_close"

export interface PlayerEvent {
    kind: PlayerEventKind
    questionId?: string
    roundId?: string
    payload?: Record<string, unknown>
    clientAt?: string
}

const FLUSH_MS = 2_000
const DRAFT_DEBOUNCE_MS = 500
const MAX_BUFFER = 200

function nowIso(): string {
    return new Date().toISOString()
}

interface Telemetry {
    send: (event: PlayerEvent) => void
    flush: () => void
    close: () => void
}

/**
 * Buffers what the contestant's browser does and posts it in batches. It is deliberately
 * fire-and-forget: a failed flush drops the batch rather than retrying forever, because the log
 * is a record of the match, not something the match depends on.
 */
export function createTelemetry(matchId: string): Telemetry {
    let buffer: PlayerEvent[] = []
    let closed = false

    const flush = () => {
        if (buffer.length === 0) return
        const events = buffer
        buffer = []
        void api<void>(`/api/matches/${matchId}/player-events`, {
            method: "POST",
            body: JSON.stringify({ events }),
        }).catch(() => {
            return
        })
    }

    const send = (event: PlayerEvent) => {
        if (closed) return
        buffer.push({ clientAt: nowIso(), ...event })
        if (buffer.length >= MAX_BUFFER) flush()
    }

    const timer = setInterval(flush, FLUSH_MS)
    if (typeof window !== "undefined") window.addEventListener("pagehide", flush)

    const close = () => {
        if (closed) return
        closed = true
        clearInterval(timer)
        if (typeof window !== "undefined") window.removeEventListener("pagehide", flush)
    }

    return { send, flush, close }
}

function questionOf(node: Element | null): string | undefined {
    const holder = node?.closest("[data-log-question]")
    const value = holder?.getAttribute("data-log-question")
    return value && value !== "" ? value : undefined
}

function describe(node: Element): string {
    const label = node.getAttribute("data-log-click")
    if (label && label !== "") return label
    const text = node.textContent?.trim()
    return text && text.length <= 60 ? text : node.tagName.toLowerCase()
}

interface Draft {
    questionId: string
    text: string
    timer: ReturnType<typeof setTimeout>
}

/**
 * Records the contestant's own trace for the round in progress: what they type (a snapshot at
 * most every 500ms, so a draft that is typed and erased is still visible), when the window or tab
 * loses focus, which controls they press, and when the live socket comes and goes.
 */
export function usePlayerTelemetry(matchId: string, roundId: string | null, enabled: boolean): void {
    const roundRef = useRef(roundId)
    useEffect(() => {
        roundRef.current = roundId
    }, [roundId])

    useEffect(() => {
        if (!enabled || !matchId) return
        const telemetry = createTelemetry(matchId)
        const drafts = new Map<string, Draft>()

        const pushDraft = (questionId: string, text: string) => {
            const existing = drafts.get(questionId)
            if (existing) clearTimeout(existing.timer)
            const timer = setTimeout(() => {
                drafts.delete(questionId)
                telemetry.send({
                    kind: "draft",
                    questionId,
                    roundId: roundRef.current ?? undefined,
                    payload: { text },
                })
            }, DRAFT_DEBOUNCE_MS)
            drafts.set(questionId, { questionId, text, timer })
        }

        const onInput = (event: Event) => {
            const target = event.target
            if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return
            const questionId = questionOf(target)
            if (!questionId) return
            pushDraft(questionId, target.value)
        }

        const onClick = (event: MouseEvent) => {
            const target = event.target
            if (!(target instanceof Element)) return
            const node = target.closest("[data-log-click]")
            if (!node) return
            const kind = node.getAttribute("data-log-kind")
            telemetry.send({
                kind: kind === "submit" ? "submit" : "click",
                questionId: questionOf(node),
                roundId: roundRef.current ?? undefined,
                payload: { label: describe(node) },
            })
        }

        const onFocus = () => telemetry.send({ kind: "focus" })
        const onBlur = () => telemetry.send({ kind: "blur" })
        const onVisibility = () => {
            telemetry.send({
                kind: "visibility",
                payload: { state: document.visibilityState },
            })
            if (document.visibilityState === "hidden") telemetry.flush()
        }

        let socketLive = false
        const offSocket = onSocketStatus((status: StreamStatus) => {
            const live = status === "live"
            if (live === socketLive) return
            socketLive = live
            telemetry.send({ kind: live ? "ws_open" : "ws_close", payload: { status } })
        })

        document.addEventListener("input", onInput, true)
        document.addEventListener("click", onClick, true)
        window.addEventListener("focus", onFocus)
        window.addEventListener("blur", onBlur)
        document.addEventListener("visibilitychange", onVisibility)

        return () => {
            for (const draft of drafts.values()) clearTimeout(draft.timer)
            drafts.clear()
            document.removeEventListener("input", onInput, true)
            document.removeEventListener("click", onClick, true)
            window.removeEventListener("focus", onFocus)
            window.removeEventListener("blur", onBlur)
            document.removeEventListener("visibilitychange", onVisibility)
            offSocket()
            telemetry.flush()
            telemetry.close()
        }
    }, [enabled, matchId])
}
