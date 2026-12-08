import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useVerdictFlash, type SeatVerdicts } from "@shared/deck/score-flash"
import { VerdictFlashLayer } from "@shared/deck/verdict-flash"
import { PlayerCard, type RailCardData } from "@shared/deck/rail-card-view"

function Probe({ points, verdicts, held }: { points: number; verdicts: SeatVerdicts; held?: SeatVerdicts }) {
    const flash = useVerdictFlash(points, verdicts, held)
    return <VerdictFlashLayer flash={flash} points={points} size={34} />
}

describe("verdict flash — the card marks the question its verdict lands on", () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it("says nothing while no verdict has landed", () => {
        render(<Probe points={20} verdicts={{}} />)
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("marks nothing for the verdicts a view already holds when it opens", () => {
        render(<Probe points={20} verdicts={{ q1: "CORRECT" }} />)
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("shows the delta and a check when a correct verdict lands", () => {
        const { rerender } = render(<Probe points={20} verdicts={{}} />)
        rerender(<Probe points={40} verdicts={{ q1: "CORRECT" }} />)

        const status = screen.getByRole("status")
        expect(status.querySelector(".lucide-check")).not.toBeNull()
        expect(status.querySelector(".lucide-x")).toBeNull()
        expect(status.textContent).toContain("+20")
        expect(status.getAttribute("aria-label")).toContain("Đúng")
    })

    it("shows a cross for a wrong verdict, with a minus not a hyphen", () => {
        const { rerender } = render(<Probe points={20} verdicts={{}} />)
        rerender(<Probe points={10} verdicts={{ q1: "INCORRECT" }} />)

        const status = screen.getByRole("status")
        expect(status.querySelector(".lucide-x")).not.toBeNull()
        expect(status.querySelector(".lucide-check")).toBeNull()
        expect(status.textContent).toContain("−10")
        expect(status.getAttribute("aria-label")).toContain("Sai")
    })

    it("plays the mark when the verdict pays nothing", () => {
        const { rerender } = render(<Probe points={20} verdicts={{}} />)
        rerender(<Probe points={20} verdicts={{ q1: "INCORRECT" }} />)

        const status = screen.getByRole("status")
        expect(status.querySelector(".lucide-x")).not.toBeNull()
        expect(status.getAttribute("aria-label")).toContain("Sai")
        expect(status.textContent).toBe("")
    })

    it("hands the card back after the beat", () => {
        const { rerender } = render(<Probe points={20} verdicts={{}} />)
        rerender(<Probe points={40} verdicts={{ q1: "CORRECT" }} />)
        expect(screen.getByRole("status")).toBeTruthy()

        act(() => {
            vi.advanceTimersByTime(2100)
        })
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("replays when the same card is graded again", () => {
        const { rerender } = render(<Probe points={20} verdicts={{}} />)
        rerender(<Probe points={40} verdicts={{ q1: "CORRECT" }} />)
        expect(screen.getByRole("status").textContent).toBe("+20")

        act(() => {
            vi.advanceTimersByTime(2100)
        })
        expect(screen.queryByRole("status")).toBeNull()

        rerender(<Probe points={40} verdicts={{ q1: "CORRECT", q2: "CORRECT" }} />)
        const status = screen.getByRole("status")
        expect(status.querySelector(".lucide-check")).not.toBeNull()
        expect(status.textContent).toBe("")
    })

    it("marks nothing when only the points move", () => {
        const { rerender } = render(<Probe points={20} verdicts={{ q1: "CORRECT" }} />)

        rerender(<Probe points={35} verdicts={{ q1: "CORRECT" }} />)
        expect(screen.queryByRole("status")).toBeNull()

        rerender(<Probe points={5} verdicts={{ q1: "CORRECT" }} />)
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("hands the card back even when the view re-renders mid-beat", () => {
        const { rerender } = render(<Probe points={20} verdicts={{}} />)
        rerender(<Probe points={40} verdicts={{ q1: "CORRECT" }} />)
        expect(screen.getByRole("status")).toBeTruthy()

        rerender(<Probe points={40} verdicts={{ q1: "CORRECT" }} />)
        act(() => {
            vi.advanceTimersByTime(2100)
        })
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("gives the card its name and score back after the beat", () => {
        const base: RailCardData = { id: "u1", name: "Hữu Khang", points: 0, state: "waiting" }
        const { rerender } = render(<PlayerCard card={{ ...base, verdicts: {} }} />)

        rerender(<PlayerCard card={{ ...base, verdicts: { q1: "INCORRECT" } }} />)
        expect(screen.getByText("Hữu Khang").closest(".contents-faded")).not.toBeNull()

        rerender(<PlayerCard card={{ ...base, verdicts: { q1: "INCORRECT" } }} />)
        act(() => {
            vi.advanceTimersByTime(2100)
        })
        expect(screen.getByText("Hữu Khang").closest(".contents-faded")).toBeNull()
    })
})

describe("verdict flash — a press the console holds plays its own mark", () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it("marks the held press the moment it lands, with no points to move", () => {
        const { rerender } = render(<Probe points={40} verdicts={{}} held={{}} />)
        rerender(<Probe points={40} verdicts={{}} held={{ q1: "CORRECT" }} />)

        const status = screen.getByRole("status")
        expect(status.querySelector(".lucide-check")).not.toBeNull()
        expect(status.getAttribute("aria-label")).toContain("Đúng")
        expect(status.textContent).toBe("")

        act(() => {
            vi.advanceTimersByTime(2100)
        })
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("crosses a held press that grades wrong", () => {
        const { rerender } = render(<Probe points={40} verdicts={{}} held={{}} />)
        rerender(<Probe points={40} verdicts={{}} held={{ q1: "INCORRECT" } } />)

        const status = screen.getByRole("status")
        expect(status.querySelector(".lucide-x")).not.toBeNull()
        expect(status.getAttribute("aria-label")).toContain("Sai")
    })

    it("the resolve re-flashes with the points it moved, not the press", () => {
        const { rerender } = render(<Probe points={40} verdicts={{}} held={{}} />)
        rerender(<Probe points={40} verdicts={{}} held={{ q1: "CORRECT" } } />)
        expect(screen.getByRole("status").textContent).toBe("")

        rerender(<Probe points={50} verdicts={{ q1: "CORRECT" }} held={{}} />)
        const status = screen.getByRole("status")
        expect(status.textContent).toContain("+10")
        expect(status.getAttribute("aria-label")).toContain("tổng 50")
    })

    it("marks nothing for a press the view already holds when it opens", () => {
        render(<Probe points={40} verdicts={{}} held={{ q1: "CORRECT" } } />)
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("stays quiet when only the points move under a held press", () => {
        const { rerender } = render(<Probe points={40} verdicts={{}} held={{ q1: "CORRECT" } } />)
        rerender(<Probe points={55} verdicts={{}} held={{ q1: "CORRECT" } } />)
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("hands the card back even when the held object is rebuilt mid-beat", () => {
        const { rerender } = render(<Probe points={40} verdicts={{}} held={{}} />)
        rerender(<Probe points={40} verdicts={{}} held={{ q1: "CORRECT" } } />)
        expect(screen.getByRole("status")).toBeTruthy()

        rerender(<Probe points={40} verdicts={{}} held={{ q1: "CORRECT" } } />)
        act(() => {
            vi.advanceTimersByTime(2100)
        })
        expect(screen.queryByRole("status")).toBeNull()
    })
})
