import { describe, expect, it } from "vitest"

import { collapseKeywordVerdicts, collapseVeDichJudges, isLiveAction, startAction, type LiveAction } from "@/lib/live-actions"
import type { ConsoleQuestion } from "@/lib/live"


const question = (over: Partial<ConsoleQuestion>): ConsoleQuestion => ({
    _id: "q",
    kind: "CHOICE",
    roundId: "giai-ma",
    turnId: "t",
    position: 0,
    questionText: "?",
    points: 10,
    payload: { acceptedAnswers: [] },
    ...over,
})

describe("startAction", () => {
    it("giai-ma carries the field and the hint order (keyword excluded, position-sorted)", () => {
        const questions = [
            question({ _id: "b", position: 2 }),
            question({ _id: "a", position: 1 }),
            question({ _id: "kw", kind: "KEYWORD", turnId: "keyword", position: 0 }),
            question({ _id: "other", roundId: "but-pha", position: 0 }),
        ]
        expect(startAction("giai-ma", { playerIds: ["p1", "p2"], questions })).toEqual({
            kind: "giai-ma.start",
            playerIds: ["p1", "p2"],
            hintIds: ["a", "b"],
        })
    })

    it("every other known round starts bare — phase 2 only when asked", () => {
        const questions = [question({})]
        expect(startAction("khoi-dong", { playerIds: ["p1"], questions }))
            .toEqual({ kind: "khoi-dong.start", phase: 1 })
        expect(startAction("but-pha", { playerIds: ["p1"], questions }))
            .toEqual({ kind: "but-pha.start" })
        expect(startAction("ve-dich", { playerIds: ["p1"], questions }))
            .toEqual({ kind: "ve-dich.start", phase: 1 })

        expect(startAction("khoi-dong", { phase: 2, playerIds: ["p1"], questions }))
            .toEqual({ kind: "khoi-dong.start", phase: 2 })
        expect(startAction("ve-dich", { phase: 2, playerIds: ["p1"], questions }))
            .toEqual({ kind: "ve-dich.start", phase: 2 })
        expect(startAction("giai-ma", { phase: 2, playerIds: ["p1"], questions }))
            .toEqual({ kind: "giai-ma.start", playerIds: ["p1"], hintIds: ["q"] })
    })

    it("an unknown round returns null — never a kind the backend would 400", () => {
        expect(startAction("mystery", { playerIds: [], questions: [] })).toBeNull()
        expect(startAction("", { playerIds: [], questions: [] })).toBeNull()
    })

    it("every start it builds is a LiveAction (type-level, asserted at runtime)", () => {
        const built: Array<LiveAction | null> = [
            startAction("giai-ma", { playerIds: ["p"], questions: [] }),
            startAction("khoi-dong", { playerIds: [], questions: [] }),
            startAction("but-pha", { playerIds: [], questions: [] }),
            startAction("ve-dich", { playerIds: [], questions: [] }),
        ]
        for (const action of built) expect(action).not.toBeNull()
    })
})

describe("collapseVeDichJudges", () => {
    it("turns a whole Chấm điểm chain into one batch action", () => {
        const actions: LiveAction[] = [
            { kind: "ve-dich.judge", playerId: "u1", correct: true },
            { kind: "ve-dich.judge", playerId: "u2", correct: false },
        ]

        expect(collapseVeDichJudges(actions)).toEqual([
            {
                kind: "ve-dich.judgeAll",
                verdicts: [
                    { playerId: "u1", correct: true },
                    { playerId: "u2", correct: false },
                ],
            },
        ])
    })

    it("leaves a chain with anything else in it alone", () => {
        const actions: LiveAction[] = [
            { kind: "ve-dich.judge", playerId: "u1", correct: true },
            { kind: "ve-dich.reveal" },
        ]

        expect(collapseVeDichJudges(actions)).toEqual(actions)
    })

    it("passes an empty chain through untouched", () => {
        expect(collapseVeDichJudges([])).toEqual([])
    })
})

describe("collapseKeywordVerdicts", () => {
    it("sends one batch action when the whole chain is keyword judging", () => {
        const actions: LiveAction[] = [
            { kind: "giai-ma.judgeKeyword", playerId: "p1", questionId: "q1", correct: true },
            { kind: "giai-ma.judgeKeyword", playerId: "p2", questionId: "q1", correct: false },
        ]

        expect(collapseKeywordVerdicts(actions)).toEqual([
            {
                kind: "giai-ma.judgeKeywords",
                verdicts: [
                    { playerId: "p1", questionId: "q1", correct: true },
                    { playerId: "p2", questionId: "q1", correct: false },
                ],
            },
        ])
    })

    it("leaves a mixed chain untouched", () => {
        const actions: LiveAction[] = [
            { kind: "giai-ma.judgeKeyword", playerId: "p1", questionId: "q1", correct: true },
            { kind: "giai-ma.endRound" },
        ]

        expect(collapseKeywordVerdicts(actions)).toBe(actions)
    })

    it("leaves an empty chain untouched", () => {
        const actions: LiveAction[] = []
        expect(collapseKeywordVerdicts(actions)).toBe(actions)
    })
})

describe("isLiveAction — the regrade verdict", () => {
    const base = { kind: "answer.regrade", questionId: "q1", playerId: "u1", delta: 5 }

    it("accepts both verdict names and the absent field", () => {
        expect(isLiveAction({ ...base, verdict: "CORRECT" })).toBe(true)
        expect(isLiveAction({ ...base, verdict: "INCORRECT" })).toBe(true)
        expect(isLiveAction(base)).toBe(true)
    })

    it("refuses any other verdict, so a misshapen body never reaches the wire", () => {
        expect(isLiveAction({ ...base, verdict: "correct" })).toBe(false)
        expect(isLiveAction({ ...base, verdict: "Đúng" })).toBe(false)
        expect(isLiveAction({ ...base, verdict: null })).toBe(false)
        expect(isLiveAction({ ...base, verdict: true })).toBe(false)
    })
})
