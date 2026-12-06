import { ROUND_LABEL } from "@shared/deck/geometry"
import type { QuestionAnswerRow } from "@/lib/live"
import type { QuestionKind, QuestionPayload } from "@shared/wire/questions"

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
    /** Points this contestant currently holds on that question; null when they never answered. */
    points: number | null
    roundId: string
    verdict: RegradeVerdict | null
}

const ROUND_PREFIX: Record<string, string> = {
    "khoi-dong": "KD",
    "giai-ma": "GM",
    "but-pha": "BP",
    "ve-dich": "VD",
}

/** The identifier is a position, not a database id: every question has one, imported or not. */
export function questionCodeOf(
    question: Pick<RegradeQuestion, "roundId" | "turnId" | "kind" | "position" | "points">,
): string {
    const prefix = ROUND_PREFIX[question.roundId] ?? question.roundId.toUpperCase()
    if (question.roundId === "khoi-dong" && question.turnId === "phase2") {
        return `${prefix}_C_${question.position}`
    }
    if (question.roundId === "giai-ma" && question.kind === "KEYWORD") {
        return `${prefix}_KEY`
    }
    if (question.roundId === "ve-dich") return `${prefix}_${question.points}_${question.position}`
    return `${prefix}_${question.position}`
}

/** What counts as the right answer, as the desk reads it: the keyword, the accepted lines,
 *  or the correct choice letters followed by their text. */
export function answerTextOf(payload: QuestionPayload | null | undefined): string {
    if (!payload) return ""
    if ("code" in payload) return payload.code
    if ("acceptedAnswers" in payload) return payload.acceptedAnswers.join(" · ")

    const { options, correctSet } = payload
    const correct = correctSet.map((id) => {
        const index = options.findIndex((option) => option.id === id)
        if (index < 0) return id
        return `${String.fromCharCode(65 + index)}. ${options[index].text}`
    })
    return correct.join(" · ")
}

export function regradeRowsOf(
    questions: RegradeQuestion[],
    answers: QuestionAnswerRow[],
    playerId: string,
): RegradeRow[] {
    const answered = new Map(
        answers.filter((row) => row.userId === playerId).map((row) => [row.questionId, row]),
    )
    return questions.map((question) => {
        const row = answered.get(question._id)
        return {
            questionId: question._id,
            code: questionCodeOf(question),
            text: question.questionText,
            answer: answerTextOf(question.payload),
            points: row?.pointsAwarded ?? null,
            roundId: question.roundId,
            verdict: row?.verdict ?? null,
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
