import type { LiveResponse, Projection } from "@/lib/live"
import type { ActionSignal } from "@shared/deck/action-flash"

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

    if (mc?.phase !== 2) return signals
    const turnPlayerId = mc.turnPlayerId
    if (turnPlayerId === null || turnPlayerId === "") return signals

    const detail = nameOf(v.projection, turnPlayerId)
    if (mc.powersLeft !== undefined) {
        if (!mc.powersLeft.includes("STAR")) {
            signals.push({ kind: "power-star", key: turnPlayerId, detail, seatId: turnPlayerId })
        }
    }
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
        const text = row.value?.text
        if (typeof text === "string" && text !== "") {
            signals.push({
                kind: "keyword-submitted",
                key: seatId + ":" + text,
                detail: nameOf(v.projection, seatId),
                seatId,
            })
        }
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
