import type { ConsoleQuestion } from "@/lib/live"

export interface JudgingIds {
    judgingId: string | null
    resolvingId: string | null
    keywordQuestionId: string | null
}

export interface JudgingInput {
    roundId: string
    questions: ConsoleQuestion[]
    openIds: readonly string[]
    selectedQ: string | null
}

const firstOrNull = (ids: readonly string[]): string | null => {
    if (ids.length > 0) return ids[0]
    return null
}

function keywordQuestionIdOf(input: JudgingInput): string | null {
    if (input.roundId !== "giai-ma") return null
    const keyword = input.questions.find((q) => q.roundId === "giai-ma" && q.kind === "KEYWORD")
    return keyword?._id ?? null
}

export function judgingIdsOf(input: JudgingInput): JudgingIds {    const keywordQuestionId = keywordQuestionIdOf(input)
    let clicked: string | null = null
    if (input.selectedQ !== null) {
        if (input.openIds.includes(input.selectedQ)) clicked = input.selectedQ
    }

    switch (input.roundId) {
        case "khoi-dong":
        case "but-pha":
            return { judgingId: clicked ?? firstOrNull(input.openIds), resolvingId: null, keywordQuestionId }
        case "giai-ma":
            return { judgingId: firstOrNull(input.openIds) ?? keywordQuestionId, resolvingId: null, keywordQuestionId }
        case "ve-dich": {
            const openId = firstOrNull(input.openIds)
            return { judgingId: openId, resolvingId: openId, keywordQuestionId }
        }
        default:
            return { judgingId: null, resolvingId: null, keywordQuestionId }
    }
}

export function veDichVerdictSeatsOf(
    veDich: { answererId: string | null; buzzerId: string | null } | null
): string[] {
    if (veDich === null) return []
    const { answererId, buzzerId } = veDich
    const seats: string[] = []
    if (answererId !== null && answererId !== "") seats.push(answererId)
    if (buzzerId !== null && buzzerId !== "" && !seats.includes(buzzerId)) seats.push(buzzerId)
    return seats
}

export function verdictSeatsOf(
    roundId: string,
    veDich: { answererId: string | null; buzzerId: string | null } | null
): readonly string[] | undefined {
    if (roundId !== "ve-dich") return undefined
    return veDichVerdictSeatsOf(veDich)
}
