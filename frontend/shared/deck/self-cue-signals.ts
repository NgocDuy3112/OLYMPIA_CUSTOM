import type { ActionSignal } from "./action-flash"
import type { PlayerView } from "./types"

/**
 * The cues a contestant sees on their own seat card.
 *
 * The console reads the whole round and plays a cue on whoever it happened to; a
 * contestant's own screen only knows itself, so it reads its own block of the view.
 * Same ring, same labels, same tones — a hand-in and a bell look the way they look
 * on the stage the operator is watching.
 */
export function selfCueSignals(view: PlayerView | undefined, myId: string | null): ActionSignal[] {
    if (!view || !myId) return []
    const signals: ActionSignal[] = []

    const keywordQuestionId = view.keyword?.questionId ?? null
    if (keywordQuestionId !== null && view.me.keywordLocked === true) {
        // Keyed on the question: locking twice on one round is still one hand-in.
        signals.push({ kind: "keyword-submitted", key: keywordQuestionId, seatId: myId })
    }

    if (view.me.buzzer === myId) {
        // Keyed on the question the bell was pressed on, so the next question rings again.
        const questionId = view.open[0]?.questionId ?? view.keyword?.questionId ?? ""
        signals.push({ kind: "buzz", key: `${questionId}:${myId}`, seatId: myId })
    }

    return signals
}
