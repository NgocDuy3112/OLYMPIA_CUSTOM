import type { LiveResponse, Projection } from "@/lib/live"
import type { ActionSignal } from "@shared/deck/action-flash"

/**
 * The cues the console stage plays, read off the live view.
 *
 * Each signal is the state an action leaves behind, never a callback: the key
 * stays while the state holds it, so a key the stage has not seen is an action
 * that just landed. Nothing here invents a timer — an action whose result the
 * view does not carry pushes no signal, and stays silent.
 *
 * Only the cues that grant or close something are left. Actions that end in a
 * verdict mark the seat card through `useVerdictFlash`, and the plain moves of
 * the round (open, reveal, clock, buzz, turn, pick…) carry no cue at all: the
 * match log and the buttons say them.
 */
export function actionSignalsOf(v: LiveResponse): ActionSignal[] {
    switch (v.roundId) {
        case "ve-dich":
            return veDichSignals(v)
        case "giai-ma":
            return giaiMaSignals(v)
        default:
            return []
    }
}

function nameOf(projection: Projection, userId: string | null): string | undefined {
    if (userId === null) return undefined
    const seat = projection.table.find((row) => row.id === userId)
    if (!seat) return undefined
    return seat.displayName
}

function veDichSignals(v: LiveResponse): ActionSignal[] {
    const signals: ActionSignal[] = []
    const mc = v.console?.roundId === "ve-dich" ? v.console.console : null

    // Phase 1 has no powers and nobody to hand the round to.
    if (mc?.phase !== 2) return signals
    const turnPlayerId = mc.turnPlayerId
    if (turnPlayerId === null || turnPlayerId === "") return signals

    const detail = nameOf(v.projection, turnPlayerId)
    // A power is declared by spending it, and a player spends it once a round:
    // the pids left are the whole datum, so their absence is the declaration.
    if (mc.powersLeft !== undefined) {
        if (!mc.powersLeft.includes("STAR")) {
            signals.push({ kind: "power-star", key: turnPlayerId, detail, seatId: turnPlayerId })
        }
        if (!mc.powersLeft.includes("ASSIGN")) {
            signals.push({ kind: "power-assign", key: turnPlayerId, detail, seatId: turnPlayerId })
        }
    }
    return signals
}

function giaiMaSignals(v: LiveResponse): ActionSignal[] {
    const mc = v.console?.roundId === "giai-ma" ? v.console.console : null
    if (mc === null) return []
    const signals: ActionSignal[] = []

    const openHintId = mc.openHintId
    if (openHintId !== null && openHintId !== "" && mc.hintsLocked === true) {
        signals.push({ kind: "lock-hints", key: openHintId })
    }

    // The keyword is judged seat by seat: every verdict that lands on the keyword
    // question is one seat's reading, and a regrade flips the key with it.
    const keyword = v.questions.find((q) => q.roundId === "giai-ma" && q.kind === "KEYWORD")
    if (keyword) {
        for (const row of v.projection.answers ?? []) {
            if (row.questionId !== keyword._id) continue
            if (row.verdict === null || row.verdict === undefined) continue
            const kind = row.verdict === "CORRECT" ? "keyword-correct" : "keyword-wrong"
            signals.push({
                kind,
                key: row.userId + ":" + row.verdict,
                detail: nameOf(v.projection, row.userId),
                seatId: row.userId,
            })
        }
    }
    return signals
}
