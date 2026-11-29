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
 * The card marks a question the moment its verdict lands, and only then.
 *
 * A verdict that appears is the one signal a resolve gives. An adjust and a regrade
 * move the points and add no verdict, so they stay quiet. The points delta still
 * feeds the label, and a verdict that pays nothing still plays the mark.
 */
export function useVerdictFlash(points: number, verdicts: SeatVerdicts): VerdictFlash | null {
    const previousPoints = useRef(points)
    const previousVerdicts = useRef<SeatVerdicts>(verdicts)
    const mounted = useRef(false)
    const [flash, setFlash] = useState<VerdictFlash | null>(null)
    const seq = useRef(0)

    useEffect(() => {
        const before = previousVerdicts.current
        const delta = points - previousPoints.current
        previousPoints.current = points
        previousVerdicts.current = verdicts
        // The first run only records: opening a view mid-match must not mark every
        // question that was graded before the view existed.
        if (!mounted.current) {
            mounted.current = true
            return
        }
        const landed = Object.entries(verdicts).find(([questionId]) => before[questionId] === undefined)
        if (landed === undefined) return
        seq.current += 1
        setFlash({ delta, correct: landed[1] === "CORRECT", seq: seq.current })
    }, [points, verdicts])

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
