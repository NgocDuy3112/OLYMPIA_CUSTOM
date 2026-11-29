import { useState } from "react"
import { errorMessage } from "@shared/lib/error-text"
import type { Projection } from "@shared/wire/live"
import type { LiveAction } from "@/lib/live-actions"

interface PendingAdjust {
    userId: string
    baseline: number | null | undefined
}

interface PendingRegrade {
    questionId: string
    playerId: string
    /** The points the server will hold once the write lands: the old value plus the
     * delta, clamped at zero the way the backend clamps it. */
    expected: number
}

interface ConsoleAdjustInput {
    sendScore: (action: LiveAction) => Promise<void>
    projection: Projection | undefined
}

interface ConsoleAdjust {
    adjustFor: string | null
    adjustPending: boolean
    adjustError: string | null
    openAdjust: (userId: string) => void
    closeAdjust: () => void
    submitAdjust: (delta: number, reason: string) => void
    regradeFor: string | null
    regradePending: boolean
    regradeError: string | null
    openRegrade: (userId: string) => void
    closeRegrade: () => void
    submitRegrade: (questionId: string, delta: number, verdict?: "CORRECT" | "INCORRECT") => void
}

export function useConsoleAdjust(input: ConsoleAdjustInput): ConsoleAdjust {
    const [adjustFor, setAdjustFor] = useState<string | null>(null)
    const [adjustAwaiting, setAdjustAwaiting] = useState<PendingAdjust | null>(null)
    const [adjustError, setAdjustError] = useState<string | null>(null)
    const [regradeFor, setRegradeFor] = useState<string | null>(null)
    const [regradeAwaiting, setRegradeAwaiting] = useState<PendingRegrade | null>(null)
    const [regradeError, setRegradeError] = useState<string | null>(null)

    const projection = input.projection

    const adjustPoints = adjustAwaiting === null
        ? undefined
        : projection?.table.find((row) => row.id === adjustAwaiting.userId)?.points
    const adjustConfirmed = adjustAwaiting !== null && adjustPoints !== adjustAwaiting.baseline
    const adjustPending = adjustAwaiting !== null && !adjustConfirmed

    const regradePoints = regradeAwaiting === null
        ? undefined
        : projection?.answers?.find(
            (row) =>
                row.questionId === regradeAwaiting.questionId
                && row.userId === regradeAwaiting.playerId
        )?.pointsAwarded
    const regradePending = regradeAwaiting !== null && regradePoints !== regradeAwaiting.expected
    const regradeConfirmed = regradeAwaiting !== null && !regradePending

    const openAdjust = (userId: string) => {
        setAdjustAwaiting(null)
        setAdjustError(null)
        setAdjustFor(userId)
    }
    const closeAdjust = () => {
        if (adjustPending) return
        setAdjustAwaiting(null)
        setAdjustError(null)
        setAdjustFor(null)
    }
    const submitAdjust = (delta: number, reason: string) => {
        if (!adjustFor || adjustPending) return
        const userId = adjustFor
        const baseline = projection?.table.find((row) => row.id === userId)?.points
        setAdjustError(null)
        setAdjustAwaiting({ userId, baseline })
        void input.sendScore({ kind: "score.adjust", userId, delta, reason }).catch((error) => {
            setAdjustAwaiting(null)
            setAdjustError(errorMessage(error))
        })
    }

    const openRegrade = (userId: string) => {
        setRegradeAwaiting(null)
        setRegradeError(null)
        setRegradeFor(userId)
    }
    const closeRegrade = () => {
        if (regradePending) return
        setRegradeAwaiting(null)
        setRegradeError(null)
        setRegradeFor(null)
    }
    const submitRegrade = (questionId: string, delta: number, verdict?: "CORRECT" | "INCORRECT") => {
        if (!regradeFor || regradePending) return
        const playerId = regradeFor
        const current = projection?.answers?.find(
            (row) => row.questionId === questionId && row.userId === playerId
        )?.pointsAwarded ?? 0
        // The backend clamps the new points at zero. A delta the clamp eats writes the
        // same value back, and the projection would never move: the dialog would stay
        // on "Đang lưu…" with its close button disabled. Refuse it here instead.
        const expected = Math.max(0, current + delta)
        if (expected === current) {
            setRegradeError("Điểm không đổi")
            return
        }
        setRegradeError(null)
        setRegradeAwaiting({ questionId, playerId, expected })
        // An absent verdict keeps the stored one. A verdict the operator picked rides
        // the same write as the points, and the backend never recomputes one from the other.
        let action: LiveAction = { kind: "answer.regrade", questionId, playerId, delta }
        if (verdict !== undefined) {
            action = { kind: "answer.regrade", questionId, playerId, delta, verdict }
        }
        void input.sendScore(action).catch((error) => {
            setRegradeAwaiting(null)
            setRegradeError(errorMessage(error))
        })
    }

    return {
        adjustFor: adjustConfirmed ? null : adjustFor,
        adjustPending,
        adjustError,
        openAdjust,
        closeAdjust,
        submitAdjust,
        regradeFor: regradeConfirmed ? null : regradeFor,
        regradePending,
        regradeError,
        openRegrade,
        closeRegrade,
        submitRegrade,
    }
}
