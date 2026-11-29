import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { RegradeDialog } from "@/console/RegradeDialog"
import { renderWithProviders } from "../helpers/render"

const rows = [
    { questionId: "q1", text: "Hà Nội là thủ đô", points: 10, roundId: "khoi-dong", verdict: "CORRECT" as const },
    { questionId: "q2", text: "Sông Hồng dài nhất", points: 0, roundId: "khoi-dong", verdict: null },
]

function draw(onSubmit = vi.fn()) {
    renderWithProviders(
        <RegradeDialog
            playerName="An"
            rows={rows}
            pending={false}
            error={null}
            onCancel={() => {}}
            onSubmit={onSubmit}
        />
    )
    return onSubmit
}

async function pick(dialog: HTMLElement, questionId: string, delta: string) {
    const row = within(dialog).getAllByRole("radio")[questionId === "q1" ? 0 : 1]
    await userEvent.click(row)
    await userEvent.type(within(dialog).getByLabelText("Điểm (+/-)"), delta)
}

describe("RegradeDialog — the verdict rides the points", () => {
    it("shows the stored verdict before the operator touches it", async () => {
        draw()
        const dialog = await screen.findByRole("dialog")

        await pick(dialog, "q1", "5")

        const correct = within(dialog).getByRole("button", { name: "Đúng" })
        expect(correct).toHaveAttribute("aria-pressed", "true")
        expect(within(dialog).getByRole("button", { name: "Sai" })).toHaveAttribute("aria-pressed", "false")
        expect(within(dialog).getByText("Đã lưu: Đúng")).toBeInTheDocument()
    })

    it("sends no verdict while the operator keeps the stored one", async () => {
        const onSubmit = draw()
        const dialog = await screen.findByRole("dialog")

        await pick(dialog, "q1", "5")
        await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }))

        expect(onSubmit).toHaveBeenCalledWith("q1", 5, undefined)
    })

    it("sends the verdict the operator picked", async () => {
        const onSubmit = draw()
        const dialog = await screen.findByRole("dialog")

        await pick(dialog, "q1", "5")
        await userEvent.click(within(dialog).getByRole("button", { name: "Sai" }))
        await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }))

        expect(onSubmit).toHaveBeenCalledWith("q1", 5, "INCORRECT")
    })

    it("marks a question nobody graded as ungraded, and still takes a verdict", async () => {
        const onSubmit = draw()
        const dialog = await screen.findByRole("dialog")

        await pick(dialog, "q2", "10")
        expect(within(dialog).getByText("Chưa chấm")).toBeInTheDocument()

        await userEvent.click(within(dialog).getByRole("button", { name: "Đúng" }))
        await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }))

        expect(onSubmit).toHaveBeenCalledWith("q2", 10, "CORRECT")
    })

    it("keeps a choice per question when the operator moves between them", async () => {
        draw()
        const dialog = await screen.findByRole("dialog")

        await pick(dialog, "q1", "5")
        await userEvent.click(within(dialog).getByRole("button", { name: "Sai" }))

        await userEvent.click(within(dialog).getAllByRole("radio")[1])
        expect(within(dialog).getByRole("button", { name: "Đúng" })).toHaveAttribute("aria-pressed", "false")

        await userEvent.click(within(dialog).getAllByRole("radio")[0])
        expect(within(dialog).getByRole("button", { name: "Sai" })).toHaveAttribute("aria-pressed", "true")
    })
})
