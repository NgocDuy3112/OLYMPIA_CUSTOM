import { useMemo, useState } from "react"
import { judgingIdsOf, type JudgingIds } from "@/console/lib/judging"
import { type ConsoleQuestion, type QuestionAnswerRow } from "@/lib/live"
import { collapseVeDichJudges, type LiveAction } from "@/lib/live-actions"

type Picked = { qid: string | null; ids: ReadonlySet<string> }
const EMPTY_PICKS: ReadonlySet<string> = new Set()

export interface ConsoleJudging extends JudgingIds {
    rows: QuestionAnswerRow[]
    keywordRows: QuestionAnswerRow[]
    overrides: Record<string, boolean>
    selectedQ: string | null
    setSelectedQ: (questionId: string | null) => void
    selectedPlayer: string | null
    setSelectedPlayer: (userId: string) => void
    selectedIds: ReadonlySet<string>
    target: string | null
    verdictOf: (questionId: string, userId: string) => "CORRECT" | "INCORRECT" | null
    setVerdict: (correct: boolean) => void
    clearVerdict: () => void
    toggleSelect: (userId: string) => void
    /**
     * Why the last verdict press did nothing, or null.
     * The console prints it in the line that holds the server refusals.
     */
    verdictRefusal: string | null
}

interface JudgingScopeInput {
    roundId: string
    questions: ConsoleQuestion[]
    openIds: readonly string[]
    answerRows: QuestionAnswerRow[]
    send: (action: LiveAction) => void
    /**
     * Seats this turn can grade, in the order the turn scores them.
     * When given, a verdict press grades a seat the engine scores and nothing else.
     * The operator names the seat with a tick, so a press cannot land on its own.
     */
    verdictSeats?: readonly string[]
}

export const NO_SEAT_REFUSAL = "Chọn thí sinh trước khi chấm"
/** A seat is picked, but this turn scores other seats — never this one. */
const NO_SEAT_NOT_IN_TURN = "Thí sinh này không được chấm ở lượt này"
/** A seat is picked on a turn that scores nobody yet: an unbuzzed duel. */
const NO_SEAT_NONE_GRADEABLE = "Lượt này chưa có ai để chấm"

/** The questions the server holds a verdict for: the resolve of each one landed. */
function resolvedQuestionsOf(answerRows: QuestionAnswerRow[]): ReadonlySet<string> {
    const resolved = new Set<string>()
    for (const row of answerRows) {
        if (row.verdict === null || row.verdict === undefined) continue
        resolved.add(row.questionId)
    }
    return resolved
}

export function useConsoleJudging(input: JudgingScopeInput): ConsoleJudging {
    const [overrides, setOverrides] = useState<Record<string, boolean>>({})
    const [selectedQ, setSelectedQ] = useState<string | null>(null)
    const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null)
    const [picked, setPicked] = useState<Picked>(() => ({ qid: null, ids: EMPTY_PICKS }))
    const [verdictRefusal, setVerdictRefusal] = useState<string | null>(null)

    // The resolve lands as a stored verdict on the answer row. From that moment the
    // server row is the record, so the console stops reading its own press.
    const resolved = useMemo(() => resolvedQuestionsOf(input.answerRows), [input.answerRows])
    // A press held for a resolved question is a shadow of that record: dropped
    // here on read, never synced in an effect.
    const held = useMemo(() => {
        const live: Record<string, boolean> = {}
        for (const [key, correct] of Object.entries(overrides)) {
            if (resolved.has(key.slice(0, key.indexOf(":")))) continue
            live[key] = correct
        }
        return live
    }, [overrides, resolved])

    const ids = judgingIdsOf({
        roundId: input.roundId,
        questions: input.questions,
        openIds: input.openIds,
        selectedQ,
    })

    const railQ = ids.judgingId ?? ids.resolvingId
    const rows = input.answerRows.filter((row) => row.questionId === railQ)
    const keywordRows = input.answerRows.filter((row) => row.questionId === ids.keywordQuestionId)

    let selectedIds: ReadonlySet<string> = EMPTY_PICKS
    if (picked.qid === ids.judgingId) selectedIds = picked.ids
    // The rail's pick is the seat to grade — no answer row required: the round
    // grades a player who never answered as wrong rather than refusing the press.
    const target = selectedPlayer

    const verdictOf = (questionId: string, userId: string): "CORRECT" | "INCORRECT" | null => {
        const key = `${questionId}:${userId}`
        if (key in held) {
            if (held[key]) return "CORRECT"
            return "INCORRECT"
        }
        // Every row of the round, not the ones on stage: a question that just closed
        // keeps the verdict it earned, and reading it back must not answer "none".
        const row = input.answerRows.find(
            (entry) => entry.questionId === questionId && entry.userId === userId,
        )
        return row?.verdict ?? null
    }

    const verdictTargets = (): string[] => {
        const ticked = [...selectedIds]
        const seats = input.verdictSeats
        if (seats === undefined) {
            if (ticked.length > 0) return ticked
            if (target !== null) return [target]
            return []
        }
        // The seat is the operator's choice, never the console's. The press grades the
        // ticked seat, or the rail's selected seat, and it has to be a seat the turn
        // scores. With neither, nothing is graded and the press names its reason.
        const tickedInTurn = ticked.filter((id) => seats.includes(id))
        if (tickedInTurn.length > 0) return tickedInTurn
        if (target !== null && seats.includes(target)) return [target]
        return []
    }

    /**
     * Why a press named no seat — and it has to be the true one. With a card
     * already ticked, "choose a contestant" is a lie the operator cannot act on:
     * three cases, three sentences — a turn that scores nobody yet (an unbuzzed
     * duel), nobody picked at all, or a picked seat this turn does not score.
     */
    const refusalOf = (): string => {
        const seats = input.verdictSeats
        if (seats !== undefined && seats.length === 0) return NO_SEAT_NONE_GRADEABLE
        if (selectedIds.size === 0 && target === null) return NO_SEAT_REFUSAL
        return NO_SEAT_NOT_IN_TURN
    }

    const setVerdict = (correct: boolean) => {
        const qid = ids.judgingId ?? ids.resolvingId
        if (!qid) return
        const targets = verdictTargets()
        if (targets.length === 0) {
            setVerdictRefusal(refusalOf())
            return
        }
        setVerdictRefusal(null)
        // The press shows at once, before the round trip: a grade is never silent. For
        // Về đích this is a preview only — the engine books the points and its row is
        // the record, so `held` drops the preview the moment the row arrives.
        setOverrides((o) => {
            const next = { ...o }
            for (const userId of targets) next[`${qid}:${userId}`] = correct
            return next
        })

        // Bứt phá finalizes the whole question in one press.
        if (input.roundId === "but-pha") {
            const verdicts = targets.map((playerId) => ({ playerId, correct }))
            input.send({ kind: "but-pha.finalize", questionId: qid, verdicts })
            return
        }
        // Về đích grades each seat it scores, and the points land at that press (a
        // flipped verdict replaces them). One press, one sound: the batch travels as a
        // single judgeAll.
        if (input.roundId === "ve-dich") {
            const judged = collapseVeDichJudges(
                targets.map((playerId) => ({ kind: "ve-dich.judge" as const, playerId, correct }))
            )
            for (const action of judged) input.send(action)
        }
    }

    // Taking a press back has to drop the held verdict of the question on screen:
    // the server verdict below it, if any, is the record and stays as it is.
    const clearVerdict = () => {
        const qid = ids.judgingId ?? ids.resolvingId
        if (!qid) return
        const prefix = `${qid}:`
        setOverrides((o) => {
            const next: Record<string, boolean> = {}
            for (const [key, value] of Object.entries(o)) {
                if (!key.startsWith(prefix)) next[key] = value
            }
            return next
        })
    }

    const toggleSelect = (userId: string) => {
        setVerdictRefusal(null)
        setPicked((prev) => {
            let base: ReadonlySet<string> = EMPTY_PICKS
            if (prev.qid === ids.judgingId) base = prev.ids
            const next = new Set(base)
            if (next.has(userId)) next.delete(userId)
            else next.add(userId)
            return { qid: ids.judgingId, ids: next }
        })
    }

    const selectPlayer = (userId: string) => {
        setVerdictRefusal(null)
        setSelectedPlayer(userId)
    }

    return {
        ...ids,
        rows,
        keywordRows,
        overrides: held,
        selectedQ,
        setSelectedQ,
        selectedPlayer,
        setSelectedPlayer: selectPlayer,
        selectedIds,
        target,
        verdictOf,
        setVerdict,
        clearVerdict,
        toggleSelect,
        verdictRefusal,
    }
}
