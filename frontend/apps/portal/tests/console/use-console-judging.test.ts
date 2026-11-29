import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { useConsoleJudging, NO_SEAT_REFUSAL } from "@/console/model/use-console-judging"
import type { QuestionAnswerRow } from "@/lib/live"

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

describe("useConsoleJudging — the operator names the seat, the press grades it", () => {
    it("grades nothing and says why with no seat selected", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.setVerdict(true))

        expect(result.current.verdictOf("q1", "u1")).toBeNull()
        expect(result.current.verdictOf("q1", "u2")).toBeNull()
        expect(result.current.overrides).toEqual({})
        expect(result.current.verdictRefusal).toBe(NO_SEAT_REFUSAL)
    })

    it("grades the ticked seat and clears the reason", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.setVerdict(true))
        act(() => result.current.toggleSelect("u2"))
        expect(result.current.verdictRefusal).toBeNull()

        act(() => result.current.setVerdict(false))

        expect(result.current.verdictOf("q1", "u1")).toBeNull()
        expect(result.current.verdictOf("q1", "u2")).toBe("INCORRECT")
    })

    it("grades the rail's selected seat when it is a seat of the turn", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.setSelectedPlayer("u1"))
        act(() => result.current.setVerdict(true))

        expect(result.current.verdictOf("q1", "u1")).toBe("CORRECT")
        expect(result.current.verdictOf("q1", "u2")).toBeNull()
    })

    it("grades nothing when the tick sits on a seat the turn does not score", () => {
        const { result } = renderJudging(["q1"], ["u1"])

        act(() => result.current.toggleSelect("u2"))
        act(() => result.current.setVerdict(true))

        expect(result.current.verdictOf("q1", "u2")).toBeNull()
        expect(result.current.verdictOf("q1", "u1")).toBeNull()
        expect(result.current.verdictRefusal).toBe("Thí sinh này không được chấm ở lượt này")
    })

    it("grades nothing when the turn has no seat the engine scores", () => {
        const { result } = renderJudging(["q1"], [])

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(true))

        expect(result.current.verdictOf("q1", "u1")).toBeNull()
        expect(result.current.overrides).toEqual({})
    })
})

describe("useConsoleJudging — a press can be taken back", () => {
    it("drops the held verdict of the question on screen", () => {
        const { result } = renderJudging(["q1"], ["u1", "u2"])

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(true))
        act(() => result.current.clearVerdict())

        expect(result.current.verdictOf("q1", "u1")).toBeNull()
        expect(result.current.overrides).toEqual({})
    })

    it("leaves the verdicts of another question alone", () => {
        const { result, rerender } = renderJudging(["q1"], ["u1"])

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(true))
        rerender({ ids: ["q2"] })
        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(false))
        act(() => result.current.clearVerdict())

        expect(result.current.verdictOf("q2", "u1")).toBeNull()
        expect(result.current.verdictOf("q1", "u1")).toBe("CORRECT")
    })
})

function renderResolving(initial: { ids: string[]; rows: QuestionAnswerRow[] }) {
    return renderHook(
        ({ ids, rows }: { ids: string[]; rows: QuestionAnswerRow[] }) => useConsoleJudging({
            roundId: "ve-dich",
            questions: [],
            openIds: ids,
            answerRows: rows,
            send: vi.fn(),
            verdictSeats: ["u1", "u2"],
        }),
        { initialProps: initial },
    )
}

const storedRow = (over: Partial<QuestionAnswerRow> = {}): QuestionAnswerRow => ({
    questionId: "q1",
    userId: "u1",
    value: null,
    verdict: "CORRECT",
    pointsAwarded: 10,
    ...over,
})

describe("useConsoleJudging — the press gives way to the stored verdict", () => {
    it("holds the press while the question is still open", () => {
        const { result } = renderResolving({ ids: ["q1"], rows: [] })

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(true))

        expect(result.current.overrides).toEqual({ "q1:u1": true })
        expect(result.current.verdictOf("q1", "u1")).toBe("CORRECT")
    })

    it("drops the press of the question once its verdict is stored", () => {
        const { result, rerender } = renderResolving({ ids: ["q1"], rows: [] })

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(true))
        rerender({ ids: ["q1"], rows: [storedRow()] })

        // The server row is the record from here on.
        expect(result.current.overrides).toEqual({})
        expect(result.current.verdictOf("q1", "u1")).toBe("CORRECT")
    })

    it("drops only the resolved question, never the one on screen", () => {
        const { result, rerender } = renderResolving({ ids: ["q1"], rows: [] })

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(true))
        rerender({ ids: ["q2"], rows: [storedRow({ questionId: "q1" })] })

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(false))

        expect(result.current.overrides).toEqual({ "q2:u1": false })
        expect(result.current.verdictOf("q2", "u1")).toBe("INCORRECT")
    })

    it("still takes a press back before the resolve", () => {
        const { result } = renderResolving({ ids: ["q1"], rows: [] })

        act(() => result.current.toggleSelect("u1"))
        act(() => result.current.setVerdict(true))
        act(() => result.current.clearVerdict())

        expect(result.current.overrides).toEqual({})
    })
})
