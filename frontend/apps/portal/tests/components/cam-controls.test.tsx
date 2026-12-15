import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { PlayerCamControls } from "@shared/deck/player-cam-controls"

describe("the desk's per-seat camera controls", () => {
    it("offers audio and camera, never a mic — the contestants speak through Discord", () => {
        render(<PlayerCamControls name="An" onToggleAudio={() => {}} onToggleVideo={() => {}} />)

        expect(screen.queryByRole("button", { name: /mic/i })).toBeNull()
        expect(screen.getByRole("button", { name: "Tắt tiếng" })).toBeTruthy()
        expect(screen.getByRole("button", { name: "Tắt camera" })).toBeTruthy()
    })

    it("reads a deafened seat in red and calls the handler", () => {
        const onToggleAudio = vi.fn()
        render(<PlayerCamControls name="An" audioMuted onToggleAudio={onToggleAudio} />)

        const button = screen.getByRole("button", { name: "Bật tiếng" })
        expect(button.className).toContain("bg-destructive")
        button.click()
        expect(onToggleAudio).toHaveBeenCalledOnce()
    })
})
