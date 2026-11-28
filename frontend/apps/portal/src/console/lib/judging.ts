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
            // The open turn's question is the one being graded, and the rail's tick
            // set is keyed on it — naming it here is what makes the next question
            // start unticked (a null id would match the empty pick set forever).
            const openId = firstOrNull(input.openIds)
            return { judgingId: openId, resolvingId: openId, keywordQuestionId }
        }
        default:
            return { judgingId: null, resolvingId: null, keywordQuestionId }
    }
}

export interface VerdictSeats {
    /** Seats this turn can grade at all, most relevant first. */
    gradeable: readonly string[]
    /** The seat a press grades when the rail has nothing ticked on it. */
    fallback: string | null
}

/**
 * Về đích scores at most two seats: the player whose turn it is, and — once the
 * buzz window names one — the buzzer. A duel (`ASSIGN`) scores the buzzer alone:
 * the engine pays the partner by rule, never by a verdict on the answerer, so
 * asking the console for one would gate the resolve on a press nothing reads.
 */
export function veDichVerdictSeatsOf(
    veDich: { answererId: string | null; buzzerId: string | null; assignedToId: string | null } | null
): VerdictSeats {
    if (veDich === null) return { gradeable: [], fallback: null }
    const { answererId, buzzerId, assignedToId } = veDich
    const gradeable: string[] = []
    if (buzzerId !== null) gradeable.push(buzzerId)
    if (assignedToId === null && answererId !== null && answererId !== buzzerId) {
        gradeable.push(answererId)
    }
    let fallback: string | null = null
    if (gradeable.length > 0) fallback = gradeable[0]
    return { gradeable, fallback }
}
