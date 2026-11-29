import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { useConsoleJudging } from "@/console/model/use-console-judging"

// Về đích grades the open turn's question: the rail's tick set belongs to that
// question, so ticking cards on one question must not carry into the next.
function renderJudging(openIds: string[], verdictSeats?: readonly string[]) {
    return renderHook(
        ({ ids }: { ids: string[] }) => useConsoleJudging({
            roundId: "ve-dich",
            questions: [],
            openIds: ids,
            answerRows: [],
            send: vi.fn(),
            verdictSeats,
        }),
        { initialProps: { ids: openIds } },
    )
}

describe("useConsoleJudging — a seat without an answer row is still gradeable", () => {
    it("takes the clicked card as the target, answer rows or not", () => {
        const { result } = renderJudging(["q1"])

        act(() => result.current.setSelectedPlayer("u2"))

        expect(result.current.rows).toEqual([])
        expect(result.current.target).toBe("u2")
    })

    it("records the verdict for that seat instead of dropping it", () => {
        const { result } = renderJudging(["q1"])

        act(() => result.current.setSelectedPlayer("u2"))
        act(() => result.current.setVerdict(false))

        expect(result.current.verdictOf("q1", "u2")).toBe("INCORRECT")
    })
})

describe("useConsoleJudging — the tick set follows the open ve-dich question", () => {
    it("keeps the ticks while the same question stays open", () => {
        const { result, rerender } = renderJudging(["q1"])

        act(() => result.current.toggleSelect("u1"))
        expect([...result.current.selectedIds]).toEqual(["u1"])

        rerender({ ids: ["q1"] })
        expect([...result.current.selectedIds]).toEqual(["u1"])
    })

    it("starts the next question unticked", () => {
        const { result, rerender } = renderJudging(["q1"])

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.toggleSelect("u2"))
        expect([...result.current.selectedIds]).toEqual(["u1", "u2"])

        rerender({ ids: ["q2"] })
        expect([...result.current.selectedIds]).toEqual([])
    })

    it("grades the open question, not the one that was ticked before", () => {
        const { result, rerender } = renderJudging(["q1"])

        act(() => result.current.toggleSelect("u1"))
        rerender({ ids: ["q2"] })

        act(() => result.current.toggleSelect("u3"))
        expect([...result.current.selectedIds]).toEqual(["u3"])
    })
})

describe("useConsoleJudging — a turn that scores two seats grades both", () => {
    it("takes the first seat still owed a verdict, and only that one", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.setVerdict(true))
        expect(result.current.verdictOf("q1", "u1")).toBe("CORRECT")
        expect(result.current.verdictOf("q1", "u2")).toBeNull()
    })

    it("a repeat press with nothing ticked pays no second seat", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.setVerdict(true))
        act(() => result.current.setVerdict(true))
        act(() => result.current.setVerdict(false))

        expect(result.current.verdictOf("q1", "u1")).toBe("CORRECT")
        expect(result.current.verdictOf("q1", "u2")).toBeNull()
    })

    it("a tick grades the second seat", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.setVerdict(true))
        act(() => result.current.toggleSelect("u2"))
        act(() => result.current.setVerdict(false))

        expect(result.current.verdictOf("q1", "u1")).toBe("CORRECT")
        expect(result.current.verdictOf("q1", "u2")).toBe("INCORRECT")
    })

    it("does nothing when the turn has no seat the engine scores", () => {
        const { result } = renderJudging(["q1"], [])

        act(() => result.current.setVerdict(true))

        expect(result.current.verdictOf("q1", "u1")).toBeNull()
        expect(result.current.overrides).toEqual({})
    })

    it("a tick still wins over the seat order", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.toggleSelect("u2"))
        act(() => result.current.setVerdict(false))

        expect(result.current.verdictOf("q1", "u1")).toBeNull()
        expect(result.current.verdictOf("q1", "u2")).toBe("INCORRECT")
    })
})

describe("useConsoleJudging — a press can be taken back", () => {
    it("drops the held verdict of the question on screen", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.setVerdict(true))
        act(() => result.current.clearVerdict())

        expect(result.current.verdictOf("q1", "u1")).toBeNull()
        expect(result.current.overrides).toEqual({})
    })

    it("leaves the verdicts of another question alone", () => {
        const { result, rerender } = renderJudging(["q1"], ["u1"])

        act(() => result.current.setVerdict(true))
        rerender({ ids: ["q2"] })
        act(() => result.current.setVerdict(false))
        act(() => result.current.clearVerdict())

        expect(result.current.verdictOf("q2", "u1")).toBeNull()
        expect(result.current.verdictOf("q1", "u1")).toBe("CORRECT")
    })
})
