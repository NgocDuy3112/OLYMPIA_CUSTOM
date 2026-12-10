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

const hint = (sourceId: string, keywordId: string, extra: Partial<Entry> = {}): Entry => ({
    roundId: "giai-ma",
    turnId: "phase1",
    sourceId,
    kind: "TEXT",
    keywordId,
    questionText: `Gợi ý ${sourceId}`,
    ...extra,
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

    it("numbers a Giải mã set the way the import names it — GM_KEY, then GM_1 to GM_8", () => {
        const entries: Entry[] = [keyword("k1", { position: 0, points: 100 })]
        for (let n = 1; n <= 8; n += 1) entries.push(hint(`h${n}`, "k1", { position: n, points: 100 }))

        const rows = toComposeRows(entries)

        expect(rows.map((row) => row.code)).toEqual([
            "GM_KEY", "GM_1", "GM_2", "GM_3", "GM_4", "GM_5", "GM_6", "GM_7", "GM_8"
        ])
        expect(rows.map((row) => row.secondary?.split(" · ")[0])).toEqual([
            "#KEY", "#1", "#2", "#3", "#4", "#5", "#6", "#7", "#8"
        ])
    })

    it("counts each keyword's hints on its own", () => {
        const entries: Entry[] = [
            keyword("k1", { position: 0 }),
            hint("h1", "k1", { position: 1 }),
            keyword("k2", { position: 2 }),
            hint("h2", "k2", { position: 3 })
        ]

        const codes = toComposeRows(entries).map((row) => row.code)

        expect(codes).toEqual(["GM_KEY", "GM_1", "GM_KEY", "GM_1"])
    })

    it("ignores a row id that is not in the list", () => {
        const entries = [keyword("k1")]

        expect(removeEntry(entries, "k9~1")).toBe(entries)
    })
})
