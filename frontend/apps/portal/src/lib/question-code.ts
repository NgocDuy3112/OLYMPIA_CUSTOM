import type { QuestionKind, QuestionPayload } from "@shared/wire/questions"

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
    hintIndex?: number
}

export function questionCodeOf(question: CodedQuestion): string {
    const prefix = ROUND_PREFIX[question.roundId] ?? question.roundId.toUpperCase()
    const n = question.position + 1
    if (question.roundId === "khoi-dong" && question.turnId === "phase2") {
        return `${prefix}_C_${n}`
    }
    if (question.roundId === "giai-ma" && question.kind === "KEYWORD") {
        return `${prefix}_KEY`
    }
    if (question.roundId === "giai-ma" && question.hintIndex !== undefined) {
        return `${prefix}_${question.hintIndex}`
    }
    if (question.roundId === "ve-dich") return `${prefix}_${question.points}_${n}`
    return `${prefix}_${n}`
}

export function answerTextOf(payload: QuestionPayload | null | undefined): string {
    if (!payload) return ""
    if ("code" in payload) return payload.code
    if ("acceptedAnswers" in payload) return payload.acceptedAnswers.join(" · ")
    return ""
}
