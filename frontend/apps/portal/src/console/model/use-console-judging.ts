import { useState } from "react"
import { judgingIdsOf, type JudgingIds } from "@/console/lib/judging"
import { type ConsoleQuestion, type QuestionAnswerRow } from "@/lib/live"
import type { LiveAction } from "@/lib/live-actions"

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
}

interface JudgingScopeInput {
    roundId: string
    questions: ConsoleQuestion[]
    openIds: readonly string[]
    answerRows: QuestionAnswerRow[]
    send: (action: LiveAction) => void
    /**
     * Seats this turn can grade, in the order the turn scores them. When given, a
     * verdict press always lands on one of them, so a tick on a seat the engine
     * ignores cannot swallow the press.
     */
    verdictSeats?: readonly string[]
}

export function useConsoleJudging(input: JudgingScopeInput): ConsoleJudging {
    const [overrides, setOverrides] = useState<Record<string, boolean>>({})
    const [selectedQ, setSelectedQ] = useState<string | null>(null)
    const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null)
    const [picked, setPicked] = useState<Picked>(() => ({ qid: null, ids: EMPTY_PICKS }))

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
        if (key in overrides) {
            if (overrides[key]) return "CORRECT"
            return "INCORRECT"
        }
        return rows.find((r) => r.userId === userId)?.verdict ?? null
    }

    const verdictTargets = (questionId: string): string[] => {
        const ticked = [...selectedIds]
        const seats = input.verdictSeats
        if (seats === undefined) {
            if (ticked.length > 0) return ticked
            if (target !== null) return [target]
            return []
        }
        const gradeable = ticked.filter((id) => seats.includes(id))
        if (gradeable.length > 0) return gradeable
        // The rail may sit ticked on a seat with nothing to grade, or unticked: the
        // press grades the first seat of the turn while the engine is still owed a
        // verdict for it. It grades that seat only — the other seat needs a tick, so a
        // stray repeat press cannot pay the buzzer by accident.
        if (seats.length === 0) return []
        if (verdictOf(questionId, seats[0]) === null) return [seats[0]]
        return []
    }

    const setVerdict = (correct: boolean) => {
        const qid = ids.judgingId ?? ids.resolvingId
        if (!qid) return
        const targets = verdictTargets(qid)
        if (targets.length === 0) return
        setOverrides((o) => {
            const next = { ...o }
            for (const userId of targets) next[`${qid}:${userId}`] = correct
            return next
        })

        if (input.roundId !== "but-pha") return
        const verdicts = targets.map((playerId) => ({ playerId, correct }))
        input.send({ kind: "but-pha.finalize", questionId: qid, verdicts })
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

    const toggleSelect = (userId: string) =>
        setPicked((prev) => {
            let base: ReadonlySet<string> = EMPTY_PICKS
            if (prev.qid === ids.judgingId) base = prev.ids
            const next = new Set(base)
            if (next.has(userId)) next.delete(userId)
            else next.add(userId)
            return { qid: ids.judgingId, ids: next }
        })

    return {
        ...ids,
        rows,
        keywordRows,
        overrides,
        selectedQ,
        setSelectedQ,
        selectedPlayer,
        setSelectedPlayer,
        selectedIds,
        target,
        verdictOf,
        setVerdict,
        clearVerdict,
        toggleSelect,
    }
}
