import { describe, expect, it } from "vitest"
import { markPlayed, playedSourceIds } from "@/features/match-question/model/usage"
import type { ComposeRow } from "@/components/compose-group"

const rows: ComposeRow[] = [
    { id: "s1~1", primary: "Câu 1" },
    { id: "s1~2", primary: "Câu 1 (bản 2)" },
    { id: "s2~1", primary: "Câu 2", badge: "KEYWORD" },
]

describe("the played mark on the match's question list", () => {
    it("collects the bank ids the match has already played", () => {
        const played = playedSourceIds([
            { questionId: "q1", sourceId: "s1", roundId: "giai-ma", openedAt: "", source: "live" },
            { questionId: "q2", sourceId: null, roundId: "", openedAt: "", source: "backfill" },
        ])

        expect([...played]).toEqual(["s1"])
    })

    it("marks both copies of a question that was played once", () => {
        const marked = markPlayed(rows, new Set(["s1"]))

        expect(marked.map((row) => row.badge)).toEqual(["đã chơi", "đã chơi", "KEYWORD"])
    })

    it("keeps the row's own badge and adds the mark", () => {
        const marked = markPlayed(rows, new Set(["s2"]))

        expect(marked[2].badge).toBe("KEYWORD · đã chơi")
    })

    it("leaves the list untouched when nothing has been played", () => {
        expect(markPlayed(rows, new Set())).toEqual(rows)
    })
})
