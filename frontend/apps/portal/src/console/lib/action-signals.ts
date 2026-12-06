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
 * Every cue names the seat it happened to, so the card of that player plays it.
 * Actions that end in a verdict mark the seat card through `useVerdictFlash`, and
 * the plain moves of the round (open, reveal, clock, buzz, turn, pick…) carry no
 * cue at all: the match log and the buttons say them.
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
    }
    // The bell rings on the seat that pressed it, keyed on the question so the next one
    // rings again. It is a press, not a ruling — the same ring a hand-in gets.
    if (mc.buzzerId) {
        const questionId = v.projection.open[0]?.questionId ?? mc.pendingQuestionId ?? ""
        signals.push({
            kind: "buzz",
            key: `${questionId}:${mc.buzzerId}`,
            detail: nameOf(v.projection, mc.buzzerId),
            seatId: mc.buzzerId,
        })
    }
    return signals
}

function giaiMaSignals(v: LiveResponse): ActionSignal[] {
    const mc = v.console?.roundId === "giai-ma" ? v.console.console : null
    if (mc === null) return []
    const keyword = v.questions.find((q) => q.roundId === "giai-ma" && q.kind === "KEYWORD")
    if (!keyword) return []

    const signals: ActionSignal[] = []
    for (const row of v.projection.answers ?? []) {
        if (row.questionId !== keyword._id) continue
        const seatId = row.userId
        // The keyword is handed in seat by seat: the text a seat has typed on the
        // keyword question is its submission, so a new text is a press that just
        // landed. Keyed on the text as well as the seat, so handing in a corrected
        // keyword rings again.
        const text = row.value?.text
        if (typeof text === "string" && text !== "") {
            signals.push({
                kind: "keyword-submitted",
                key: seatId + ":" + text,
                detail: nameOf(v.projection, seatId),
                seatId,
            })
        }
        // The reading lands later, and a regrade flips the key with it.
        if (row.verdict === null || row.verdict === undefined) continue
        signals.push({
            kind: row.verdict === "CORRECT" ? "keyword-correct" : "keyword-wrong",
            key: seatId + ":" + row.verdict,
            detail: nameOf(v.projection, seatId),
            seatId,
        })
    }
    return signals
}
