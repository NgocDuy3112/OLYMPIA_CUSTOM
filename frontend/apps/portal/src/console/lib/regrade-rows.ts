import { ROUND_LABEL } from "@shared/deck/geometry"
import type { QuestionMark } from "@shared/wire/live"
import type { QuestionKind, QuestionPayload } from "@shared/wire/questions"
import { answerTextOf, questionCodeOf } from "@/lib/question-code"

export type RegradeVerdict = "CORRECT" | "INCORRECT"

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

export interface RegradeRow {
    questionId: string
    code: string
    text: string
    answer: string
    answered: boolean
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
