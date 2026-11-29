import { useEffect, useRef, useState } from "react"
import type { Verdict } from "@shared/wire/live"

export interface VerdictFlash {
    delta: number
    correct: boolean
    seq: number
}

/** The verdicts a view holds for one seat, keyed by question id. */
export type SeatVerdicts = Record<string, Verdict>

const FLASH_MS = 2000

/**
 * The card marks a question the moment its verdict lands, and only then — and a
 * press the console holds lands too, so the operator's grade is never silent.
 *
 * A server verdict flashes with the points it moved; a held press has no points
 * yet and flashes the mark alone. An adjust and a regrade move the points and
 * add no verdict, so they stay quiet.
 */
export function useVerdictFlash(
    points: number,
    verdicts: SeatVerdicts,
    held: SeatVerdicts = {},
): VerdictFlash | null {
    const previousPoints = useRef(points)
    const previousVerdicts = useRef<SeatVerdicts>(verdicts)
    const previousHeld = useRef<SeatVerdicts>(held)
    const mounted = useRef(false)
    const [flash, setFlash] = useState<VerdictFlash | null>(null)
    const seq = useRef(0)

    useEffect(() => {
        const before = previousVerdicts.current
        const heldBefore = previousHeld.current
        const delta = points - previousPoints.current
        previousPoints.current = points
        previousVerdicts.current = verdicts
        previousHeld.current = held
        // The first run only records: opening a view mid-match must not mark every
        // question that was graded before the view existed.
        if (!mounted.current) {
            mounted.current = true
            return
        }
        const landed = Object.entries(verdicts).find(([questionId]) => before[questionId] === undefined)
        if (landed !== undefined) {
            seq.current += 1
            setFlash({ delta, correct: landed[1] === "CORRECT", seq: seq.current })
            return
        }
        // The press the console holds: no server row yet, no points to move — the
        // mark alone says the grade was taken. It leaves `held` the moment the
        // server verdict arrives, which flashes above with its delta instead.
        const pressed = Object.entries(held).find(
            ([questionId]) => heldBefore[questionId] === undefined && verdicts[questionId] === undefined,
        )
        if (pressed !== undefined) {
            seq.current += 1
            setFlash({ delta: 0, correct: pressed[1] === "CORRECT", seq: seq.current })
        }
    }, [points, verdicts, held])

    // The beat hands the card back on its own timer. The rails rebuild the
    // verdicts object on every render, so the hand-back lives in its own effect:
    // a re-render mid-beat must never cancel it and freeze the fade open.
    useEffect(() => {
        if (flash === null) return
        const timer = setTimeout(() => setFlash(null), FLASH_MS)
        return () => clearTimeout(timer)
    }, [flash])

    return flash
}

export function fmtDelta(delta: number): string {
    if (delta > 0) return "+" + delta
    return "−" + Math.abs(delta)
}
