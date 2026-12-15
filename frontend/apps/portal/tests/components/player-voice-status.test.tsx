import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PlayerVoiceStatus } from "@shared/deck/player-voice-status"
import { PlayerCard } from "@shared/deck/rail-card-view"

describe("PlayerVoiceStatus — what the card says about a seat's ear", () => {
    it("draws nothing while the seat can hear", () => {
        const { container } = render(<PlayerVoiceStatus name="An" deafened={false} />)
        expect(container).toBeEmptyDOMElement()
    })

    it("draws nothing when the card knows nothing about the seat", () => {
        const { container } = render(<PlayerVoiceStatus name="An" />)
        expect(container).toBeEmptyDOMElement()
    })

    it("marks a deafened seat with a volume-off icon", () => {
        const { container } = render(<PlayerVoiceStatus name="An" deafened />)

        expect(container.querySelector(".lucide-volume-x")).not.toBeNull()
        expect(container.querySelector(".lucide-mic-off")).toBeNull()
        expect(screen.getByLabelText("An: tắt tiếng")).toBeTruthy()
    })

    it("sits in the bottom-right corner and never eats a click", () => {
        const { container } = render(<PlayerVoiceStatus name="An" deafened />)
        const mark = container.firstElementChild!

        expect(mark.className).toContain("bottom-[0.35cqw]")
        expect(mark.className).toContain("right-[0.35cqw]")
        expect(mark.className).toContain("pointer-events-none")
    })
})

describe("PlayerCard — the voice mark rides the card", () => {
    const card = (over: Record<string, unknown> = {}) => ({
        id: "u1",
        name: "An",
        points: 10,
        state: "waiting" as const,
        ...over,
    })

    it("shows the mark only when the seat is deafened", () => {
        const { container, rerender } = render(<PlayerCard card={card()} />)
        expect(container.querySelector(".lucide-volume-x")).toBeNull()

        rerender(<PlayerCard card={card({ audioMuted: true })} />)
        expect(container.querySelector(".lucide-volume-x")).not.toBeNull()
        expect(container.querySelector(".lucide-mic-off")).toBeNull()
    })
})
