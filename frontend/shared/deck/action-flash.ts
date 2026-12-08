import { createContext, useEffect, useRef, useState } from "react"

export type ActionFlashKind =
    | "power-star"
    | "buzz"
    | "keyword-submitted"
    | "keyword-correct"
    | "keyword-wrong"

export interface ActionSignal {
    kind: ActionFlashKind
    key: string
    detail?: string
    seatId?: string
}

export interface ActionFlash {
    kind: ActionFlashKind
    detail: string | null
    seatId: string | null
    seq: number
}

export const ActionFlashContext = createContext<ActionFlash | null>(null)

export const ACTION_FLASH_MS = 1800

const keyOf = (signal: ActionSignal): string => `${signal.kind}:${signal.key}`

export function useActionFlash(signals: ActionSignal[]): ActionFlash | null {
    const [flash, setFlash] = useState<ActionFlash | null>(null)
    const held = useRef<Set<string> | null>(null)
    const seq = useRef(0)
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        const current = new Set(signals.map(keyOf))
        const before = held.current
        held.current = current
        if (before === null) return
        let landed: ActionSignal | null = null
        for (const signal of signals) {
            if (!before.has(keyOf(signal))) landed = signal
        }
        if (landed === null) return
        seq.current += 1
        setFlash({
            kind: landed.kind,
            detail: landed.detail ?? null,
            seatId: landed.seatId ?? null,
            seq: seq.current,
        })
        if (timer.current !== null) clearTimeout(timer.current)
        timer.current = setTimeout(() => setFlash(null), ACTION_FLASH_MS)
    }, [signals])

    useEffect(() => () => {
        if (timer.current !== null) clearTimeout(timer.current)
    }, [])

    return flash
}
