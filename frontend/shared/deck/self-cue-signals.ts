import type { ActionSignal } from "./action-flash"
import type { PlayerView } from "./types"

export function selfCueSignals(view: PlayerView | undefined, myId: string | null): ActionSignal[] {
    if (!view || !myId) return []
    const signals: ActionSignal[] = []

    const keywordQuestionId = view.keyword?.questionId ?? null
    if (keywordQuestionId !== null && view.me.keywordLocked === true) {
        signals.push({ kind: "keyword-submitted", key: keywordQuestionId, seatId: myId })
    }

    if (view.me.buzzer === myId) {
        const questionId = view.open[0]?.questionId ?? view.keyword?.questionId ?? ""
        signals.push({ kind: "buzz", key: `${questionId}:${myId}`, seatId: myId })
    }

    return signals
}
