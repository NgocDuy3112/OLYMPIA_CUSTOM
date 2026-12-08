import { describe, expect, it } from "vitest"
import { pendingPicksOf } from "../deck/ve-dich-board"

const board = [
    { questionId: "q20a", value: 20, where: "pending" },
    { questionId: "q30a", value: 30, where: "pending" },
    { questionId: "q20b", value: 20, where: "pending" },
]

describe("pendingPicksOf — the staged batch reads in pick order", () => {
    it("follows the turn record, not the board's band/assembly order", () => {
        // Picked 20, 20, then 30: the board array has the 30 in the middle, the record does not.
        expect(pendingPicksOf(board, ["q20a", "q20b", "q30a"])).toEqual(["q20a", "q20b", "q30a"])
    })

    it("keeps a staged cell the record does not name yet, after the named ones", () => {
        // A frame can land between the pick and the turn record catching up.
        expect(pendingPicksOf(board, ["q20b"])).toEqual(["q20b", "q20a", "q30a"])
    })

    it("ignores record entries that are no longer staged", () => {
        expect(pendingPicksOf(board, ["q20a", "qPlayed", "q20b", "q30a"])).toEqual(["q20a", "q20b", "q30a"])
    })

    it("falls back to the board when no record exists (an older frame)", () => {
        expect(pendingPicksOf(board)).toEqual(["q20a", "q30a", "q20b"])
        expect(pendingPicksOf(board, [])).toEqual(["q20a", "q30a", "q20b"])
    })

    it("never names a cell that is not staged", () => {
        const mixed = [
            { questionId: "q20a", value: 20, where: "pending" },
            { questionId: "q30a", value: 30, where: "free" },
            { questionId: "q30b", value: 30, where: "taken" },
        ]
        expect(pendingPicksOf(mixed, ["q30a", "q30b", "q20a"])).toEqual(["q20a"])
    })

    it("reads an absent board as nothing staged", () => {
        expect(pendingPicksOf(null)).toEqual([])
        expect(pendingPicksOf(undefined, ["q20a"])).toEqual([])
    })
})
