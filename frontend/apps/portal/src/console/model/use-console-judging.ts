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
    verdictRefusal: string | null
}

interface JudgingScopeInput {
    roundId: string
    questions: ConsoleQuestion[]
    openIds: readonly string[]
    answerRows: QuestionAnswerRow[]
    send: (action: LiveAction) => void
    verdictSeats?: readonly string[]
}

export const NO_SEAT_REFUSAL = "Chọn thí sinh trước khi chấm"
const NO_SEAT_NOT_IN_TURN = "Thí sinh này không được chấm ở lượt này"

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

    const resolved = useMemo(() => resolvedQuestionsOf(input.answerRows), [input.answerRows])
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
    const target = selectedPlayer

    const verdictOf = (questionId: string, userId: string): "CORRECT" | "INCORRECT" | null => {
        const key = `${questionId}:${userId}`
        if (key in held) {
            if (held[key]) return "CORRECT"
            return "INCORRECT"
        }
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
        const tickedInTurn = ticked.filter((id) => seats.includes(id))
        if (tickedInTurn.length > 0) return tickedInTurn
        if (target !== null && seats.includes(target)) return [target]
        return []
    }

    const refusalOf = (): string => {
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
        setOverrides((o) => {
            const next = { ...o }
            for (const userId of targets) next[`${qid}:${userId}`] = correct
            return next
        })

        if (input.roundId === "but-pha") {
            const verdicts = targets.map((playerId) => ({ playerId, correct }))
            input.send({ kind: "but-pha.finalize", questionId: qid, verdicts })
            return
        }
        if (input.roundId === "ve-dich") {
            const judged = collapseVeDichJudges(
                targets.map((playerId) => ({ kind: "ve-dich.judge" as const, playerId, correct }))
            )
            for (const action of judged) input.send(action)
        }
    }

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
