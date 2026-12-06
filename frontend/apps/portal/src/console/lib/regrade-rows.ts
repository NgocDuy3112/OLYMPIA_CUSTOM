import { ROUND_LABEL } from "@shared/deck/geometry"
import type { QuestionMark } from "@shared/wire/live"
import type { QuestionKind, QuestionPayload } from "@shared/wire/questions"
import { answerTextOf, questionCodeOf } from "@/lib/question-code"

export type RegradeVerdict = "CORRECT" | "INCORRECT"

/** The fields a code and an answer line are read from — a frozen match question and the
 *  console's own view of one both fit. */
export interface RegradeQuestion {
    _id: string
    roundId: string
    turnId: string
    position: number
    kind: QuestionKind
    questionText: string
    points: number
    payload: QuestionPayload
}

/**
 * One line of the regrade form: a question of the match, whether or not this contestant
 * answered it — the desk corrects points, not just the answers already on screen.
 */
export interface RegradeRow {
    questionId: string
    /** A short handle the desk can say out loud ("BP3"), derived from where the
     *  question sits in the match — imported sheets and hand-assembled rounds alike. */
    code: string
    text: string
    answer: string
    /** The seat has a record on this question, even if nobody graded it yet. */
    answered: boolean
    /** Points this contestant currently holds on that question; null when they have none yet. */
    points: number | null
    roundId: string
    verdict: RegradeVerdict | null
}

export { answerTextOf, questionCodeOf }

export function regradeRowsOf(
    questions: RegradeQuestion[],
    marks: QuestionMark[],
    playerId: string,
): RegradeRow[] {
    // The console sends a mark for every question of the match, not only for the one on
    // screen, so a correction on an earlier round starts from the points it already holds.
    const answered = new Map(
        marks.filter((row) => row.userId === playerId).map((row) => [row.questionId, row]),
    )
    return questions.map((question) => {
        const mark = answered.get(question._id)
        return {
            questionId: question._id,
            code: questionCodeOf(question),
            text: question.questionText,
            answer: answerTextOf(question.payload),
            answered: mark !== undefined,
            points: mark?.pointsAwarded ?? null,
            roundId: question.roundId,
            verdict: mark?.verdict ?? null,
        }
    })
}

export interface RegradeGroup {
    roundId: string
    label: string
    rows: RegradeRow[]
}

/** Rounds in the order the match runs them; anything the labels do not know keeps the order
 *  the questions arrived in. */
export function regradeGroupsOf(rows: RegradeRow[]): RegradeGroup[] {
    const order: string[] = []
    for (const roundId of Object.keys(ROUND_LABEL)) {
        if (rows.some((row) => row.roundId === roundId)) order.push(roundId)
    }
    for (const row of rows) {
        if (!order.includes(row.roundId)) order.push(row.roundId)
    }
    return order.map((roundId) => ({
        roundId,
        label: ROUND_LABEL[roundId] ?? roundId,
        rows: rows.filter((row) => row.roundId === roundId),
    }))
}
