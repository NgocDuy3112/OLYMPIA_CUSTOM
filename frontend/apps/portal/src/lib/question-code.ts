import type { ChoiceOption, QuestionKind, QuestionPayload } from "@shared/wire/questions"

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

export function answerTextOf(payload: QuestionPayload | null | undefined): string {
    if (!payload) return ""
    if ("code" in payload) return payload.code
    if ("acceptedAnswers" in payload) return payload.acceptedAnswers.join(" · ")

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
