import { useEffect, useRef, useState } from "react"
import type { Verdict } from "@shared/wire/live"

export interface VerdictFlash {
    delta: number
    correct: boolean
    seq: number
}

export type SeatVerdicts = Record<string, Verdict>

const FLASH_MS = 2000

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
        const pressed = Object.entries(held).find(
            ([questionId]) => heldBefore[questionId] === undefined && verdicts[questionId] === undefined,
        )
        if (pressed !== undefined) {
            seq.current += 1
            setFlash({ delta: 0, correct: pressed[1] === "CORRECT", seq: seq.current })
        }
    }, [points, verdicts, held])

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
