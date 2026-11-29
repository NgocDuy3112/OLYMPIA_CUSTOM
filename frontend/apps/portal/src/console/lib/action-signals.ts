import type { LiveResponse, Projection } from "@/lib/live"
import type { ActionSignal } from "@shared/deck/action-flash"
import type { TieBreakView } from "@/rounds/tiebreak/types"

/**
 * The cues the console stage plays, read off the live view.
 *
 * Each signal is the state an action leaves behind, never a callback: the key
 * stays while the state holds it, so a key the stage has not seen is an action
 * that just landed. Nothing here invents a timer — an action whose result the
 * view does not carry pushes no signal, and stays silent.
 *
 * Actions that end in a verdict (resolve, judge, finalize, record or judge an
 * oral answer) are not here: the verdict writes an answer row, and the seat card
 * marks it through `useVerdictFlash`. Two cues for one press would say it twice.
 */
export function actionSignalsOf(v: LiveResponse): ActionSignal[] {
    switch (v.roundId) {
        case "ve-dich":
            return veDichSignals(v)
        case "giai-ma":
            return giaiMaSignals(v)
        case "but-pha":
            return butPhaSignals(v)
        case "khoi-dong":
            return khoiDongSignals(v)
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
    const projection = v.projection
    const open = projection.open[0] ?? null

    if (open) {
        const qid = open.questionId
        signals.push({ kind: "open-question", key: qid })
        if (mc?.revealed === true) signals.push({ kind: "reveal", key: qid })
        if (mc?.clockStarted === true || open.deadlineAt !== null) {
            signals.push({ kind: "start-clock", key: qid })
        }
        if (mc?.openStage === "buzz") signals.push({ kind: "open-buzz", key: qid })
        if (mc?.buzzerId != null && mc.buzzerId !== "") {
            signals.push({
                kind: "buzz",
                key: qid + ":" + mc.buzzerId,
                detail: nameOf(projection, mc.buzzerId),
            })
        }
    }

    // Phase 1 has no per-player turn, no powers and nobody to hand the round to.
    if (mc?.phase !== 2) return signals
    const turnPlayerId = mc.turnPlayerId
    if (turnPlayerId === null || turnPlayerId === "") return signals

    const detail = nameOf(projection, turnPlayerId)
    // A power is declared by spending it, and a player spends it once a round:
    // the pids left are the whole datum, so their absence is the declaration.
    if (mc.powersLeft !== undefined) {
        if (!mc.powersLeft.includes("STAR")) {
            signals.push({ kind: "power-star", key: turnPlayerId, detail })
        }
        if (!mc.powersLeft.includes("ASSIGN")) {
            signals.push({ kind: "power-assign", key: turnPlayerId, detail })
        }
    }
    // "Hết lượt" is the turn moving on: the operator sees who holds it now.
    signals.push({ kind: "turn", key: turnPlayerId, detail })
    return signals
}

function giaiMaSignals(v: LiveResponse): ActionSignal[] {
    const mc = v.console?.roundId === "giai-ma" ? v.console.console : null
    if (mc === null) return []
    const signals: ActionSignal[] = []

    const openHintId = mc.openHintId
    if (openHintId !== null && openHintId !== "") {
        signals.push({ kind: "open-hint", key: openHintId })
        if (mc.windowOpen) signals.push({ kind: "hint-window", key: openHintId })
        if (mc.hintsLocked === true) signals.push({ kind: "lock-hints", key: openHintId })
    }

    const keyword = v.questions.find((q) => q.roundId === "giai-ma" && q.kind === "KEYWORD")
    if (keyword && mc.keywordWindowOpen === true) {
        signals.push({ kind: "keyword-window", key: keyword._id })
    }
    // The keyword is judged seat by seat: every verdict that lands on the keyword
    // question is one seat's reading, and a regrade flips the key with it.
    if (keyword) {
        for (const row of v.projection.answers ?? []) {
            if (row.questionId !== keyword._id) continue
            if (row.verdict === null || row.verdict === undefined) continue
            const kind = row.verdict === "CORRECT" ? "keyword-correct" : "keyword-wrong"
            signals.push({
                kind,
                key: row.userId + ":" + row.verdict,
                detail: nameOf(v.projection, row.userId),
            })
        }
    }
    return signals
}

function butPhaSignals(v: LiveResponse): ActionSignal[] {
    const mc = v.console?.roundId === "but-pha" ? v.console.console : null
    const signals: ActionSignal[] = []

    // The round names the question it is on before the answer is shown.
    if (mc?.questionId != null && mc.questionId !== "") {
        signals.push({ kind: "open-question", key: mc.questionId })
    }
    const open = v.projection.open[0] ?? null
    if (open) {
        signals.push({ kind: "reveal", key: open.questionId })
        if (mc?.clockStarted === true || open.deadlineAt !== null) {
            signals.push({ kind: "start-clock", key: open.questionId })
        }
    }
    return signals
}

function khoiDongSignals(v: LiveResponse): ActionSignal[] {
    const mc = v.console?.roundId === "khoi-dong" ? v.console.console : null
    const signals: ActionSignal[] = []
    const projection = v.projection

    const selected = projection.selectedPlayerId ?? null
    if (selected !== null && selected !== "") {
        signals.push({ kind: "select-seat", key: selected, detail: nameOf(projection, selected) })
    }

    // The individual run names the seat sitting the question, and the clock it runs.
    const oral = projection.oral ?? null
    if (oral) {
        signals.push({ kind: "next-question", key: oral.questionId })
        if (oral.deadlineAt !== null) signals.push({ kind: "start-clock", key: oral.questionId })
    }

    // The shared run moves by index: the window opens on the question on screen.
    if (mc) {
        if (mc.windowOpen) signals.push({ kind: "start-clock", key: "window:" + mc.questionIndex })
        if (mc.questionIndex > 0) {
            signals.push({ kind: "next-question", key: "index:" + mc.questionIndex })
        }
    }
    return signals
}

/** The tiebreak keeps its own view, so its cues are read from that view. */
export function tieBreakSignalsOf(view: TieBreakView | null): ActionSignal[] {
    if (view === null) return []
    const signals: ActionSignal[] = []
    const qid = view.questionId
    if (qid === null || qid === "") return signals
    signals.push({ kind: "open-question", key: qid })
    if (view.windowOpen) signals.push({ kind: "open-buzz", key: qid })
    const buzzer = view.window.buzzer ?? null
    if (buzzer !== null && buzzer !== "") {
        const seat = view.players.find((player) => player.id === buzzer)
        signals.push({ kind: "buzz", key: qid + ":" + buzzer, detail: seat?.displayName })
    }
    return signals
}
