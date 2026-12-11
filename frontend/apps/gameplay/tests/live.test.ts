import { describe, expect, it } from "vitest"
import { liveRefetchInterval, playerScreenOf, type LiveView } from "@/lib/live"

const view = (over: Partial<LiveView>): LiveView => ({
    matchId: "m1",
    roundId: "khoi-dong",
    version: 1,
    stage: "pending",
    open: [],
    table: [],
    me: { pickedTiles: [], hintVerdicts: {} },
    hintAnswers: {},
    keywordDeadlineAt: null,
    keywordLength: 7,
    keywordKind: "letters",
    ...over,
})

const openWindow = (questionId: string) => [
    { questionId, deadlineAt: "2026-01-01T00:00:15.000Z", question: null },
]

describe("playerScreenOf — the câu hỏi phụ", () => {
    it("a running tie-break owns the screen, whatever the round underneath is", () => {
        expect(playerScreenOf(view({
            roundId: "ve-dich",
            stage: "ended",
            tiebreak: {
                matchId: "m1",
                version: 2,
                stage: "tiebreak",
                questionId: "t1",
                cursor: 0,
                ended: false,
                window: { mode: "Buzz", eligibility: "Everyone", locked: false },
                windowOpen: true,
                deadlineAt: null,
                players: [],
                me: null,
                question: null,
            },
        }))).toBe("tiebreak")
    })
})

describe("playerScreenOf — the lobby", () => {
    it("a round the console has not started is the lobby", () => {
        expect(playerScreenOf(view({ stage: "pending" }))).toBe("lobby")
        expect(playerScreenOf(view({ roundId: "ve-dich", stage: "pending" }))).toBe("lobby")
    })

    it("an ended round is the lobby — waiting for the console to advance", () => {
        expect(playerScreenOf(view({ roundId: "giai-ma", stage: "ended" }))).toBe("lobby")
        expect(playerScreenOf(view({ roundId: "but-pha", stage: "ended" }))).toBe("lobby")
        expect(playerScreenOf(view({ roundId: "ve-dich", stage: "ended" }))).toBe("lobby")
    })

    it("an ended round is the lobby for EVERY round — one rule, no exceptions", () => {
        expect(playerScreenOf(view({ roundId: "khoi-dong", stage: "ended" }))).toBe("lobby")
    })
})

describe("playerScreenOf — khoi-dong", () => {
    it("phase 1 is the rieng screen, phase 2 the chung", () => {
        expect(playerScreenOf(view({ roundId: "khoi-dong", stage: "phase1" }))).toBe("khoi-dong-rieng")
        expect(playerScreenOf(view({ roundId: "khoi-dong", stage: "phase2" }))).toBe("khoi-dong-chung")
    })

    it("a stage khoi-dong never has degrades to the rieng layout", () => {
        expect(playerScreenOf(view({ roundId: "khoi-dong", stage: "phase3" }))).toBe("khoi-dong-rieng")
    })
})

describe("playerScreenOf — giai-ma and but-pha", () => {
    it("giai-ma plays one screen: windows open or not", () => {
        expect(playerScreenOf(view({ roundId: "giai-ma", stage: "hints" }))).toBe("giai-ma")
        expect(playerScreenOf(
            view({ roundId: "giai-ma", stage: "hints", open: openWindow("h2") })
        )).toBe("giai-ma")
    })

    it("but-pha plays its sprint screen", () => {
        expect(playerScreenOf(view({ roundId: "but-pha", stage: "question" }))).toBe("but-pha")
    })
})

describe("playerScreenOf — ve-dich", () => {
    it("no open question is the board, in both phases", () => {
        expect(playerScreenOf(view({ roundId: "ve-dich", stage: "phase1" }))).toBe("ve-dich-pick")
        expect(playerScreenOf(view({ roundId: "ve-dich", stage: "phase2" }))).toBe("ve-dich-pick")
    })

    it("an open question splits by phase: typed chung, oral rieng", () => {
        expect(playerScreenOf(
            view({ roundId: "ve-dich", stage: "phase1", open: openWindow("q1") })
        )).toBe("ve-dich-chung")
        expect(playerScreenOf(
            view({ roundId: "ve-dich", stage: "phase2", open: openWindow("q1") })
        )).toBe("ve-dich-rieng")
    })
})

describe("playerScreenOf — degrading kindly", () => {
    it("an unknown round is ALWAYS the lobby — it has no screen", () => {
        expect(playerScreenOf(view({ roundId: "mystery-round", stage: "question" }))).toBe("lobby")
        expect(playerScreenOf(
            view({ roundId: "mystery-round", stage: "question", open: openWindow("q1") })
        )).toBe("lobby")
        expect(playerScreenOf(view({ roundId: "mystery-round", stage: "pending" }))).toBe("lobby")
        expect(playerScreenOf(view({ roundId: "mystery-round", stage: "phase2" }))).toBe("lobby")
    })
})

describe("liveRefetchInterval — the stream owns the view while it is up", () => {
    it("polls the REST view whenever the hub stream is not live", () => {
        expect(liveRefetchInterval("idle")).toBe(3_000)
        expect(liveRefetchInterval("connecting")).toBe(3_000)
        expect(liveRefetchInterval("reconnecting")).toBe(3_000)
        expect(liveRefetchInterval("stopped")).toBe(3_000)
    })

    it("stops polling once the stream is live — frames keep the view current", () => {
        expect(liveRefetchInterval("live")).toBe(false)
    })
})
