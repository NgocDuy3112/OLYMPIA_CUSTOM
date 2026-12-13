import { render, fireEvent, act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { usePlayerTelemetry } from "@shared/lib/telemetry"

function Harness({ matchId = "m1" }: { matchId?: string }) {
    usePlayerTelemetry(matchId, "giai-ma", true)
    return (
        <div data-log-question="q1">
            <input aria-label="answer" defaultValue="" />
            <button type="button" data-log-click="Gửi đáp án" data-log-kind="submit">Gửi</button>
            <button type="button" data-log-click="Bấm chuông">Buzz</button>
        </div>
    )
}

function calls() {
    const mock = vi.mocked(fetch)
    return mock.mock.calls
        .filter((call) => String(call[0]).includes("/player-events"))
        .map((call) => JSON.parse(String(call[1]?.body)))
}

interface RecordedEvent {
    kind: string
    questionId?: string
    roundId?: string
    payload: { text?: string; label?: string; state?: string }
}

function events(): RecordedEvent[] {
    return calls().flatMap((body) => body.events as RecordedEvent[])
}

beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal("fetch", vi.fn(async () => ({
        ok: true,
        status: 204,
        statusText: "",
        json: async () => ({}),
    }) as unknown as Response))
})

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

describe("the contestant's own trace", () => {
    it("records a draft snapshot after the typing settles, not on every keystroke", async () => {
        const { getByLabelText } = render(<Harness />)
        const input = getByLabelText("answer")

        fireEvent.input(input, { target: { value: "c" } })
        fireEvent.input(input, { target: { value: "con" } })
        fireEvent.input(input, { target: { value: "con ng" } })

        await act(async () => {
            vi.advanceTimersByTime(600)
            vi.advanceTimersByTime(2_100)
        })

        const drafts = events().filter((event) => event.kind === "draft")
        expect(drafts).toHaveLength(1)
        expect(drafts[0].payload.text).toBe("con ng")
        expect(drafts[0].questionId).toBe("q1")
        expect(drafts[0].roundId).toBe("giai-ma")
    })

    it("records a draft that was erased before it was sent", async () => {
        const { getByLabelText } = render(<Harness />)
        const input = getByLabelText("answer")

        fireEvent.input(input, { target: { value: "hà nội" } })
        await act(async () => {
            vi.advanceTimersByTime(600)
        })
        fireEvent.input(input, { target: { value: "" } })
        await act(async () => {
            vi.advanceTimersByTime(600)
            vi.advanceTimersByTime(2_100)
        })

        const drafts = events().filter((event) => event.kind === "draft")
        expect(drafts.map((event) => event.payload.text)).toEqual(["hà nội", ""])
    })

    it("tells a submit from a plain click", async () => {
        const { getByText } = render(<Harness />)

        fireEvent.click(getByText("Gửi"))
        fireEvent.click(getByText("Buzz"))

        await act(async () => {
            vi.advanceTimersByTime(2_100)
        })

        const sent = events().filter((event) => event.kind === "submit" || event.kind === "click")
        expect(sent.map((event) => [event.kind, event.payload.label])).toEqual([
            ["submit", "Gửi đáp án"],
            ["click", "Bấm chuông"],
        ])
    })

    it("records the tab going away and coming back", async () => {
        render(<Harness />)

        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true })
        await act(async () => {
            document.dispatchEvent(new Event("visibilitychange"))
            vi.advanceTimersByTime(2_100)
        })
        Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true })
        await act(async () => {
            document.dispatchEvent(new Event("visibilitychange"))
            vi.advanceTimersByTime(2_100)
        })

        const states = events()
            .filter((event) => event.kind === "visibility")
            .map((event) => event.payload.state)
        expect(states).toEqual(["hidden", "visible"])
    })
})
