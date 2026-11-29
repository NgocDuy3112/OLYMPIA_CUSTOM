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

/**
 * Về đích scores at most two seats: the player whose turn it is, and — once the
 * buzz window names one — the buzzer. The list is in the order the turn scores
 * them, because a press with nothing ticked grades the first seat still owed a
 * verdict: marking the answerer right has to be reachable without first ticking
 * the answerer's card.
 *
 * A duel (`ASSIGN`) scores the buzzer alone: the engine pays the partner by rule,
 * never by a verdict on the answerer, so asking the console for one would gate the
 * resolve on a press nothing reads. Before anyone buzzes, a duel therefore has
 * no gradeable seat at all.
 */
export function veDichVerdictSeatsOf(
    veDich: { answererId: string | null; buzzerId: string | null; assignedToId: string | null } | null
): string[] {
    if (veDich === null) return []
    const { answererId, buzzerId, assignedToId } = veDich
    // Phase 1 leaves the answerer blank on the wire: a blank id is no seat at all.
    const seats: string[] = []
    if (assignedToId === null && answererId !== null && answererId !== "") seats.push(answererId)
    if (buzzerId !== null && buzzerId !== "" && !seats.includes(buzzerId)) seats.push(buzzerId)
    return seats
}

/**
 * The seats a press may grade — only Về đích names them, because only its turn
 * scores a fixed set. Every other round grades whatever the operator ticked (or
 * selected), so it passes no list at all: an empty list would take the branch
 * that refuses every press, seat ticked or not, and Bứt phá went dark that way.
 */
export function verdictSeatsOf(
    roundId: string,
    veDich: { answererId: string | null; buzzerId: string | null; assignedToId: string | null } | null
): readonly string[] | undefined {
    if (roundId !== "ve-dich") return undefined
    return veDichVerdictSeatsOf(veDich)
}
