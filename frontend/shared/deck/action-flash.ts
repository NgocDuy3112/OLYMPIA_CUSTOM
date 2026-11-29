import { useEffect, useRef, useState } from "react"

/**
 * Every round action whose result the operator can see on the stage.
 *
 * A verdict pays on its own seat card (`useVerdictFlash`), so the actions that
 * carry a verdict are not here — only the ones that move the round.
 */
export type ActionFlashKind =
    | "power-star"
    | "power-assign"
    | "keyword-correct"
    | "keyword-wrong"
    | "open-question"
    | "reveal"
    | "start-clock"
    | "open-buzz"
    | "buzz"
    | "turn"
    | "next-question"
    | "open-hint"
    | "hint-window"
    | "keyword-window"
    | "lock-hints"
    | "select-seat"

/**
 * An action that has landed: `kind` names the cue, `key` is the datum it landed
 * on, and `detail` says which seat it happened to.
 *
 * A signal is held for as long as the view holds its state, so a key the screen
 * has not seen before is an action that just happened. There is no timer here:
 * an action whose result the view does not carry pushes no signal at all.
 */
export interface ActionSignal {
    kind: ActionFlashKind
    key: string
    detail?: string
}

export interface ActionFlash {
    kind: ActionFlashKind
    detail: string | null
    seq: number
}

/** How long one cue holds the stage. The CSS fade starts 250ms before this. */
export const ACTION_FLASH_MS = 1800

const keyOf = (signal: ActionSignal): string => `${signal.kind}:${signal.key}`

/**
 * Plays the cue of the action that just landed, and only then.
 *
 * The screen records the signals it opens with and marks nothing: entering a
 * round mid-match must not replay every action already in the state. When a
 * chain lands two actions at once, the last new signal is the one the operator
 * is waiting on, so that is the cue that plays.
 */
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
        setFlash({ kind: landed.kind, detail: landed.detail ?? null, seq: seq.current })
        if (timer.current !== null) clearTimeout(timer.current)
        timer.current = setTimeout(() => setFlash(null), ACTION_FLASH_MS)
    }, [signals])

    useEffect(() => () => {
        if (timer.current !== null) clearTimeout(timer.current)
    }, [])

    return flash
}
