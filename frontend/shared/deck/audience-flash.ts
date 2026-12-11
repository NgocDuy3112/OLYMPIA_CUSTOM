import type { ActionSignal } from "./action-flash"
import type { PlayerView } from "./types"

function nameOf(view: PlayerView, id: string | null | undefined): string | undefined {
    if (!id) return undefined
    return view.table.find((row) => row.id === id)?.displayName
}

function veDichSignals(view: PlayerView): ActionSignal[] {
    const facts = view.facts ?? {}
    if (facts.phase !== 2) return []
    const turnPlayerId = facts.turnPlayerId ?? view.turnPlayerId ?? null
    if (!turnPlayerId) return []
    const signals: ActionSignal[] = []
    if (facts.powersLeft !== undefined && !facts.powersLeft.includes("STAR")) {
        signals.push({
            kind: "power-star",
            key: turnPlayerId,
            detail: nameOf(view, turnPlayerId),
            seatId: turnPlayerId,
        })
    }
    if (facts.buzzerId) {
        const questionId = view.open[0]?.questionId ?? facts.pendingQuestionId ?? ""
        signals.push({
            kind: "buzz",
            key: `${questionId}:${facts.buzzerId}`,
            detail: nameOf(view, facts.buzzerId),
            seatId: facts.buzzerId,
        })
    }
    return signals
}

function giaiMaSignals(view: PlayerView): ActionSignal[] {
    const keywordId = view.keyword?.questionId ?? null
    if (!keywordId) return []
    const facts = view.facts ?? {}
    const signals: ActionSignal[] = []
    for (const player of facts.players ?? []) {
        if (!player.keywordLocked) continue
        signals.push({
            kind: "keyword-submitted",
            key: player.id,
            detail: nameOf(view, player.id),
            seatId: player.id,
        })
    }
    for (const row of view.publicVerdicts ?? []) {
        if (row.questionId !== keywordId) continue
        signals.push({
            kind: row.verdict === "CORRECT" ? "keyword-correct" : "keyword-wrong",
            key: `${row.userId}:${row.verdict}`,
            detail: nameOf(view, row.userId),
            seatId: row.userId,
        })
    }
    return signals
}

/**
 * The desk's stage flashes, read off the public projection: the wall never sees the judging
 * panel, so the signals come from the facts and the published verdicts instead of the answers
 * rows the console keeps behind the desk.
 */
export function audienceSignalsOf(view: PlayerView): ActionSignal[] {
    if (view.roundId === "ve-dich") return veDichSignals(view)
    if (view.roundId === "giai-ma") return giaiMaSignals(view)
    return []
}
