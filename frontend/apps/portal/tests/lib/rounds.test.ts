import { describe, expect, it } from "vitest"

import { endRoundPlanOf, nextQuestionPlanOf, railVariantOf } from "@/rounds"
import { hetLuotAction } from "@/rounds/ve-dich/logic"
import type { QuestionAnswerRow } from "@/lib/live"


type PlanInput = Parameters<typeof endRoundPlanOf>[1]

const input = (over: Partial<PlanInput> = {}): PlanInput => ({
    stage: "phase2",
    hasOralRun: false,
    openIds: [],
    openQuestionPosition: null,
    rows: [],
    overrides: {},
    ...over,
})

const row = (userId: string, verdict: QuestionAnswerRow["verdict"]): QuestionAnswerRow => ({
    questionId: "q1",
    userId,
    value: { text: "đáp án" },
    verdict,
    pointsAwarded: verdict === "CORRECT" ? 10 : 0,
})

describe("railVariantOf — identity cards vs answer rows", () => {
    it("the personal rounds draw compact cards; the judging rounds draw answer rows", () => {
        expect(railVariantOf({ roundId: "khoi-dong", stage: "phase1", veDichPhase: null })).toBe("compact")
        expect(railVariantOf({ roundId: "mystery", stage: "phase1", veDichPhase: null })).toBe("compact")
        expect(railVariantOf({ roundId: "khoi-dong", stage: "phase2", veDichPhase: null })).toBe("answers")
        expect(railVariantOf({ roundId: "mystery", stage: "phase2", veDichPhase: null })).toBe("answers")
        expect(railVariantOf({ roundId: "giai-ma", stage: "hints", veDichPhase: null })).toBe("answers")
        expect(railVariantOf({ roundId: "but-pha", stage: "question", veDichPhase: null })).toBe("answers")
        expect(railVariantOf({ roundId: "ve-dich", stage: "phase1", veDichPhase: 1 })).toBe("answers")
        expect(railVariantOf({ roundId: "ve-dich", stage: "phase2", veDichPhase: 2 })).toBe("compact")
    })
})

describe("endRoundPlanOf — what Kết thúc sends (one press ends the round)", () => {
    it("an unknown round plans nothing — the lobby owns it", () => {
        expect(endRoundPlanOf("mystery", input())).toEqual([])
    })

    it("khoi-dong phase 1: only wraps up an open run — the waiting room owns the phase change", () => {
        expect(endRoundPlanOf("khoi-dong", input({ stage: "phase1", hasOralRun: true })))
            .toEqual([{ kind: "khoi-dong.timeOutRun" }])
        expect(endRoundPlanOf("khoi-dong", input({ stage: "phase1", hasOralRun: false })))
            .toEqual([])
    })

    it("khoi-dong phase 2 is a race — Kết thúc just ends the round", () => {
        expect(endRoundPlanOf("khoi-dong", input({
            openIds: ["q1"],
            overrides: { "q1:u1": true },
        }))).toEqual([{ kind: "khoi-dong.endRound" }])
    })

    it("giai-ma: closes the open hint window, else ends the round", () => {
        expect(endRoundPlanOf("giai-ma", input({ stage: "hints", openIds: ["h1"] })))
            .toEqual([{ kind: "giai-ma.closeHintWindow" }])
        expect(endRoundPlanOf("giai-ma", input({ stage: "hints" })))
            .toEqual([{ kind: "giai-ma.endRound" }])
    })

    it("but-pha: ONE press ends — committing the open question first if unjudged", () => {
        expect(endRoundPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b1"],
            rows: [row("u1", null), row("u2", null)],
            overrides: { "b1:u1": true, "b1:u2": false },
        }))).toEqual([
            {
                kind: "but-pha.finalize",
                questionId: "b1",
                verdicts: [
                    { playerId: "u1", correct: true },
                    { playerId: "u2", correct: false },
                ],
            },
            { kind: "but-pha.endRound" },
        ])

        expect(endRoundPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b1"],
            rows: [row("u1", null), row("u2", null)],
            overrides: { "b1:u2": true },
        }))).toEqual([
            {
                kind: "but-pha.finalize",
                questionId: "b1",
                verdicts: [{ playerId: "u2", correct: true }],
            },
            { kind: "but-pha.endRound" },
        ])

        expect(endRoundPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b1"],
            rows: [row("u2", null)],
        }))).toEqual([{ kind: "but-pha.endRound" }])

        expect(endRoundPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b1"],
            rows: [row("u1", "INCORRECT")],
        }))).toEqual([{ kind: "but-pha.endRound" }])

        expect(endRoundPlanOf("but-pha", input({ stage: "question" })))
            .toEqual([{ kind: "but-pha.endRound" }])
    })

    it("ve-dich: Về sảnh only navigates — the round stays resumable", () => {
        expect(endRoundPlanOf("ve-dich", input({ stage: "phase2", openIds: ["v1"] })))
            .toEqual([])
    })
})

describe("nextQuestionPlanOf — what Tính giờ sends (pick a NEW question)", () => {
    it("no open question → just open the clock", () => {
        expect(nextQuestionPlanOf("but-pha", input({ stage: "question" })))
            .toEqual([{ kind: "but-pha.openQuestion" }])
    })

    it("mid-round: commit the current question, advance, open the next", () => {
        expect(nextQuestionPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b1"],
            openQuestionPosition: 2,
            rows: [row("u2", null)],
            overrides: { "b1:u2": true },
        }))).toEqual([
            { kind: "but-pha.finalize", questionId: "b1", verdicts: [{ playerId: "u2", correct: true }] },
            { kind: "but-pha.closeQuestion" },
            { kind: "but-pha.openQuestion" },
        ])

        expect(nextQuestionPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b1"],
            openQuestionPosition: 2,
            rows: [row("u2", null)],
        }))).toEqual([
            { kind: "but-pha.closeQuestion" },
            { kind: "but-pha.openQuestion" },
        ])
    })

    it("the LAST question: commit and advance only — the engine ends the round", () => {
        expect(nextQuestionPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b4"],
            openQuestionPosition: 4,
            rows: [row("u1", "CORRECT")],
        }))).toEqual([
            { kind: "but-pha.closeQuestion" },
        ])
    })

    it("positions are 0-based: the 4th question (position 3) is the last one", () => {
        expect(nextQuestionPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b4"],
            openQuestionPosition: 3,
            rows: [row("u1", "CORRECT")],
        }))).toEqual([
            { kind: "but-pha.closeQuestion" },
        ])

        expect(nextQuestionPlanOf("but-pha", input({
            stage: "question",
            openIds: ["b3"],
            openQuestionPosition: 2,
            rows: [row("u1", "CORRECT")],
        }))).toEqual([
            { kind: "but-pha.closeQuestion" },
            { kind: "but-pha.openQuestion" },
        ])
    })
})

describe("hetLuotAction — what Hết lượt sends", () => {
    it("resolves a player who never answered as wrong — no answer is not a blocker", () => {
        expect(hetLuotAction({ answererVerdict: null, buzzerId: null, buzzerVerdict: null }))
            .toEqual({ kind: "ve-dich.resolve", answerer: false })
    })

    it("resolves with the answerer's verdict when nobody buzzed", () => {
        expect(hetLuotAction({ answererVerdict: "CORRECT", buzzerId: null, buzzerVerdict: null }))
            .toEqual({ kind: "ve-dich.resolve", answerer: true })
        expect(hetLuotAction({ answererVerdict: "INCORRECT", buzzerId: null, buzzerVerdict: null }))
            .toEqual({ kind: "ve-dich.resolve", answerer: false })
    })

    it("carries the buzzer's verdict too — an ungraded buzzer counts as wrong", () => {
        expect(hetLuotAction({ answererVerdict: "INCORRECT", buzzerId: "u2", buzzerVerdict: "CORRECT" }))
            .toEqual({ kind: "ve-dich.resolve", answerer: false, buzzer: true })
        expect(hetLuotAction({ answererVerdict: "CORRECT", buzzerId: "u2", buzzerVerdict: null }))
            .toEqual({ kind: "ve-dich.resolve", answerer: true, buzzer: false })
    })

    it("phase 2 settles the question and lands back on the pick board", () => {
        expect(hetLuotAction({
            answererVerdict: "CORRECT", buzzerId: null, buzzerVerdict: null,
        })).toEqual({ kind: "ve-dich.resolve", answerer: true })
    })

    it("phase 1 just advances the picked set", () => {
        expect(hetLuotAction({ phase: 1, answererVerdict: null, buzzerId: null, buzzerVerdict: null }))
            .toEqual({ kind: "ve-dich.closeQuestion" })
    })
})
