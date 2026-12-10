import { describe, expect, it } from "vitest"

import type { ConsoleQuestion } from "@/lib/live"
import type { QuestionMark } from "@shared/wire/live"
import {
    answerTextOf,
    questionCodeOf,
    regradeGroupsOf,
    regradeRowsOf,
} from "@/console/lib/regrade-rows"

const question = (over: Partial<ConsoleQuestion>): ConsoleQuestion =>
    ({
        _id: "q",
        roundId: "but-pha",
        turnId: "phase1",
        position: 1,
        kind: "TEXT",
        questionText: "Câu hỏi",
        points: 10,
        payload: { acceptedAnswers: ["đáp án"] },
        ...over,
    }) as ConsoleQuestion

describe("the question code the regrade form shows", () => {
    it("names a khởi động question by its position", () => {
        expect(questionCodeOf(question({ roundId: "khoi-dong", turnId: "phase1", position: 4 })))
            .toBe("KD_5")
    })

    it("keeps the shared half of khởi động apart from the individual half", () => {
        expect(questionCodeOf(question({ roundId: "khoi-dong", turnId: "phase2", position: 2 })))
            .toBe("KD_C_3")
    })

    it("gives the giải mã keyword its own handle", () => {
        expect(questionCodeOf(question({ roundId: "giai-ma", kind: "KEYWORD", position: 1 })))
            .toBe("GM_KEY")
        expect(questionCodeOf(question({ roundId: "giai-ma", kind: "TEXT", position: 3 })))
            .toBe("GM_4")
    })

    it("numbers a hint inside its set when the set is known", () => {
        const coded = (position: number, hintIndex: number) => questionCodeOf({
            roundId: "giai-ma", turnId: "phase1", kind: "TEXT", position, points: 10, hintIndex
        })

        expect(coded(1, 1)).toBe("GM_1")
        expect(coded(8, 8)).toBe("GM_8")
    })

    it("carries the về đích value, because the same question number repeats per value", () => {
        expect(questionCodeOf(question({ roundId: "ve-dich", position: 1, points: 30 })))
            .toBe("VD_30_2")
    })

    it("still answers for a round it does not know", () => {
        expect(questionCodeOf(question({ roundId: "phu-ho", position: 6 }))).toBe("PHU-HO_7")
    })
})

describe("the answer line of the regrade form", () => {
    it("joins the accepted answers of a text question", () => {
        expect(answerTextOf({ acceptedAnswers: ["1945", "năm 1945"] })).toBe("1945 · năm 1945")
    })

    it("shows the keyword of a giải mã question", () => {
        expect(answerTextOf({ code: "OLYMPIA" })).toBe("OLYMPIA")
    })

    it("has nothing to say without a payload", () => {
        expect(answerTextOf(null)).toBe("")
    })
})

describe("the rows the regrade form lists", () => {
    const answers: QuestionMark[] = [
        { questionId: "q1", userId: "u1", verdict: "CORRECT", pointsAwarded: 20 },
        { questionId: "q1", userId: "u2", verdict: "INCORRECT", pointsAwarded: 0 },
    ]

    it("lists every question of the match, marked or not", () => {
        const rows = regradeRowsOf(
            [
                question({ _id: "q1", position: 0, questionText: "Một" }),
                question({ _id: "q2", position: 1, questionText: "Hai" }),
            ],
            answers,
            "u1",
        )

        expect(rows.map((row) => row.questionId)).toEqual(["q1", "q2"])
        expect(rows[0]).toMatchObject({ code: "BP_1", points: 20, verdict: "CORRECT" })
        expect(rows[1]).toMatchObject({ code: "BP_2", points: null, verdict: null })
    })

    it("carries this contestant's points, not another seat's", () => {
        const rows = regradeRowsOf([question({ _id: "q1" })], answers, "u2")
        expect(rows[0]).toMatchObject({ points: 0, verdict: "INCORRECT" })
    })
})

describe("the order the regrade form groups rounds in", () => {
    const row = (questionId: string, roundId: string) => ({
        questionId,
        code: questionId,
        text: questionId,
        answer: "",
        answered: false,
        points: null,
        roundId,
        verdict: null,
    })

    it("runs the rounds in the order the match runs them", () => {
        const groups = regradeGroupsOf([
            row("b1", "but-pha"),
            row("k1", "khoi-dong"),
            row("v1", "ve-dich"),
            row("g1", "giai-ma"),
        ])

        expect(groups.map((group) => group.label)).toEqual([
            "Khởi động",
            "Giải mã",
            "Bứt phá",
            "Về đích",
        ])
        expect(groups[0].rows.map((groupRow) => groupRow.questionId)).toEqual(["k1"])
    })

    it("keeps a round it does not know, after the ones it does", () => {
        const groups = regradeGroupsOf([row("x1", "phu-ho"), row("k1", "khoi-dong")])
        expect(groups.map((group) => group.roundId)).toEqual(["khoi-dong", "phu-ho"])
    })
})
