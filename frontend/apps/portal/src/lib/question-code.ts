import type { ChoiceOption, QuestionKind, QuestionPayload } from "@shared/wire/questions"

/**
 * The short handle a question answers to. It is a position, not a database id: every
 * question has one — imported from a sheet or assembled by hand — and it says where the
 * question sits in the match, which is how the desk talks about it out loud.
 */
const ROUND_PREFIX: Record<string, string> = {
    "khoi-dong": "KD",
    "giai-ma": "GM",
    "but-pha": "BP",
    "ve-dich": "VD",
}

export interface CodedQuestion {
    roundId: string
    turnId: string
    kind: QuestionKind
    position: number
    points: number
}

export function questionCodeOf(question: CodedQuestion): string {
    const prefix = ROUND_PREFIX[question.roundId] ?? question.roundId.toUpperCase()
    // Positions are stored from zero; the desk counts questions from one, and so does the
    // "#n" printed beside them.
    const n = question.position + 1
    if (question.roundId === "khoi-dong" && question.turnId === "phase2") {
        return `${prefix}_C_${n}`
    }
    if (question.roundId === "giai-ma" && question.kind === "KEYWORD") {
        return `${prefix}_KEY`
    }
    if (question.roundId === "ve-dich") return `${prefix}_${question.points}_${n}`
    return `${prefix}_${n}`
}

/**
 * What counts as the right answer, as it is read on screen: the keyword of a giải mã
 * question, the accepted lines of a text question, or the correct choice letters followed
 * by their text.
 */
export function answerTextOf(payload: QuestionPayload | null | undefined): string {
    if (!payload) return ""
    if ("code" in payload) return payload.code
    if ("acceptedAnswers" in payload) return payload.acceptedAnswers.join(" · ")

    // A payload can arrive as {} from a half-filled bank row; that is a question with no
    // answer to show, not a reason to blow up the whole list.
    const choice = payload as { options?: ChoiceOption[]; correctSet?: string[] }
    const options = Array.isArray(choice.options) ? choice.options : []
    const correctSet = Array.isArray(choice.correctSet) ? choice.correctSet : []
    return correctSet
        .map((id) => {
            const index = options.findIndex((option) => option.id === id)
            if (index < 0) return id
            return `${String.fromCharCode(65 + index)}. ${options[index].text}`
        })
        .join(" · ")
}
