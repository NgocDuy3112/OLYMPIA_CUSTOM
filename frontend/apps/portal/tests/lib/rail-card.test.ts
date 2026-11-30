import { describe, expect, it } from "vitest"
import { railCardClass, railCardState, railScoreClass } from "@shared/deck/rail-card"


describe("railCardState", () => {
    it("locked-out looks grey, no hue", () => {
        expect(railCardState({ locked: true })).toBe("wrong")
        expect(railCardClass("wrong")).toContain("bg-[#101116]")
        expect(railCardClass("wrong")).toContain("text-muted-foreground")
        expect(railScoreClass("wrong")).toContain("muted")
    })

    it("the buzzed seat wears the loudest ring — white, and nothing else does", () => {
        expect(railCardState({ buzzing: true })).toBe("buzzing")
        expect(railCardClass("buzzing")).toContain("ring-4")
        expect(railCardClass("buzzing")).toContain("ring-white")
        expect(railCardClass("buzzing")).not.toBe(railCardClass("picked"))
    })

    it("the seat in the turn, the seat marked for grading and the buzz read differently", () => {
        // §7.4: a Về đích turn holds at most three kinds of seat, and the operator has to
        // tell them apart at a glance — one colour each, never two rings the same.
        const active = railCardClass("active")
        const picked = railCardClass("picked")
        const buzzing = railCardClass("buzzing")
        const submitted = railCardClass("submitted")

        expect(new Set([active, picked, buzzing, submitted]).size).toBe(4)

        // Amber edges the seat whose turn it is; green marks the seat being graded.
        expect(active).toContain("warning")
        expect(picked).toContain("success")
        expect(submitted).toContain("info")

        // The score wears the same hue as the edge, so the card reads at a glance.
        expect(railScoreClass("active")).toContain("warning")
        expect(railScoreClass("picked")).toContain("success")
    })

    it("locked beats the buzz — the seat is out either way", () => {
        expect(railCardState({ buzzing: true, locked: true })).toBe("wrong")
    })

    it("everything else waits: dark tint, no outline", () => {
        expect(railCardState({})).toBe("waiting")
        expect(railCardClass("waiting")).toContain("bg-[#16181e]")
        expect(railCardClass("waiting")).toContain("ring-white/10")
        expect(railCardClass("waiting")).not.toContain("outline-dashed")
        expect(railCardClass("buzzing")).toContain("bg-[#3a4150]")
    })
})
