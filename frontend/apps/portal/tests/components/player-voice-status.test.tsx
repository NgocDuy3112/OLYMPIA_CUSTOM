import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PlayerVoiceStatus } from "@shared/deck/player-voice-status"
import { PlayerCard } from "@shared/deck/rail-card-view"

/**
 * The card's voice mark: it says only what is off, in the bottom-right corner, and never
 * shows a camera state — the video is a LiveKit track the card already draws.
 */
describe("PlayerVoiceStatus — what the card says about a mic and an ear", () => {
    it("draws nothing while the seat has an open mic and can hear", () => {
        const { container } = render(
            <PlayerVoiceStatus name="An" micMuted={false} deafened={false} />,
        )
        expect(container).toBeEmptyDOMElement()
    })

    it("draws nothing when the card knows nothing about the seat", () => {
        const { container } = render(<PlayerVoiceStatus name="An" />)
        expect(container).toBeEmptyDOMElement()
    })

    it("marks a closed mic with a mic-off icon", () => {
        const { container } = render(<PlayerVoiceStatus name="An" micMuted />)

        expect(container.querySelector(".lucide-mic-off")).not.toBeNull()
        expect(container.querySelector(".lucide-volume-x")).toBeNull()
        expect(screen.getByLabelText("An: tắt mic")).toBeTruthy()
    })

    it("marks a deafened seat with a volume-off icon", () => {
        const { container } = render(<PlayerVoiceStatus name="An" deafened />)

        expect(container.querySelector(".lucide-volume-x")).not.toBeNull()
        expect(container.querySelector(".lucide-mic-off")).toBeNull()
        expect(screen.getByLabelText("An: tắt tiếng")).toBeTruthy()
    })

    it("marks both, and never a camera", () => {
        const { container } = render(<PlayerVoiceStatus name="An" micMuted deafened />)

        expect(container.querySelector(".lucide-mic-off")).not.toBeNull()
        expect(container.querySelector(".lucide-volume-x")).not.toBeNull()
        expect(container.querySelector(".lucide-camera, .lucide-camera-off")).toBeNull()
        expect(screen.getByLabelText("An: tắt mic, tắt tiếng")).toBeTruthy()
    })

    it("sits in the bottom-right corner and never eats a click", () => {
        const { container } = render(<PlayerVoiceStatus name="An" micMuted />)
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

    it("shows the mark only when the seat is muted or deafened", () => {
        const { container, rerender } = render(<PlayerCard card={card()} />)
        expect(container.querySelector(".lucide-mic-off")).toBeNull()

        rerender(<PlayerCard card={card({ micOn: false })} />)
        expect(container.querySelector(".lucide-mic-off")).not.toBeNull()

        rerender(<PlayerCard card={card({ audioMuted: true })} />)
        expect(container.querySelector(".lucide-volume-x")).not.toBeNull()
        expect(container.querySelector(".lucide-mic-off")).toBeNull()
    })
})
