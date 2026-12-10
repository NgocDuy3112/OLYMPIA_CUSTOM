import { describe, expect, it } from "vitest"
import { removeEntry, toComposeRows } from "@/features/match-question/model/draft"
import type { Entry } from "@/features/match-question/model/types"

const keyword = (sourceId: string, extra: Partial<Entry> = {}): Entry => ({
    roundId: "giai-ma",
    turnId: "phase1",
    sourceId,
    kind: "KEYWORD",
    questionText: `Từ khoá ${sourceId}`,
    ...extra,
})

const hint = (sourceId: string, keywordId: string): Entry => ({
    roundId: "giai-ma",
    turnId: "phase1",
    sourceId,
    kind: "TEXT",
    keywordId,
    questionText: `Gợi ý ${sourceId}`,
})

describe("removeEntry — the × in the compose list", () => {
    it("removes a keyword question, leaving the others alone", () => {
        const entries = [keyword("k1"), keyword("k2")]

        expect(removeEntry(entries, "k1~1").map((entry) => entry.sourceId)).toEqual(["k2"])
    })

    it("removes only the clicked copy of a duplicated question", () => {
        const entries = [keyword("k1"), keyword("k1"), keyword("k1")]

        expect(removeEntry(entries, "k1~2").map((entry) => `${entry.sourceId}`)).toEqual(["k1", "k1"])
        expect(removeEntry(entries, "k1~1")).toHaveLength(2)
    })

    it("takes the hints of a removed keyword with it", () => {
        const entries = [keyword("k1"), hint("h1", "k1"), hint("h2", "k1"), keyword("k2"), hint("h3", "k2")]

        const next = removeEntry(entries, "k1~1")

        expect(next.map((entry) => entry.sourceId)).toEqual(["k2", "h3"])
    })

    it("keeps the hints of the keyword that stays", () => {
        const entries = [keyword("k1"), hint("h1", "k1")]

        expect(removeEntry(entries, "k1~1")).toEqual([])
    })

    it("removing a text question never touches the keywords", () => {
        const entries = [keyword("k1"), hint("h1", "k1")]

        expect(removeEntry(entries, "h1~1").map((entry) => entry.sourceId)).toEqual(["k1"])
    })

    it("tells the desk how many hints go with the keyword they are about to remove", () => {
        const rows = toComposeRows([keyword("k1"), hint("h1", "k1"), hint("h2", "k1"), keyword("k2")])

        expect(rows.find((row) => row.id === "k1~1")?.removesHints).toBe(2)
        expect(rows.find((row) => row.id === "k2~1")?.removesHints).toBeUndefined()
        expect(rows.find((row) => row.id === "h1~1")?.removesHints).toBeUndefined()
    })

    it("ignores a row id that is not in the list", () => {
        const entries = [keyword("k1")]

        expect(removeEntry(entries, "k9~1")).toBe(entries)
    })
})
