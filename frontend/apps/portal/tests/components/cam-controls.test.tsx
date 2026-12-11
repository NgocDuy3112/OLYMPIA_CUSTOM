import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PlayerCamControls } from "@shared/deck/player-cam-controls"

function micButton(): HTMLElement {
    return screen.getByRole("button", { name: /mic/i })
}

describe("the desk's per-seat mic control", () => {
    it("stays neutral while nobody has reported a state", () => {
        render(<PlayerCamControls name="An" />)

        expect(micButton().getAttribute("title")).toBe("Tắt tiếng người chơi")
        expect(micButton().className).not.toContain("bg-destructive")
    })

    it("reads on when the player reported the mic on", () => {
        render(<PlayerCamControls name="An" micOn />)

        expect(micButton().getAttribute("title")).toBe("Tắt tiếng người chơi")
        expect(micButton().getAttribute("aria-pressed")).toBe("true")
    })

    it("reads off, in red, only when the player reported the mic off", () => {
        render(<PlayerCamControls name="An" micOn={false} />)

        expect(micButton().getAttribute("title")).toBe("Bật tiếng người chơi")
        expect(micButton().className).toContain("bg-destructive")
    })
})
