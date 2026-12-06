import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { RegradeDialog } from "@/console/RegradeDialog"
import { renderWithProviders } from "../helpers/render"

const rows = [
    {
        questionId: "q1",
        code: "KD_1",
        text: "Hà Nội là thủ đô",
        answer: "Hà Nội",
        answered: true,
        points: 10,
        roundId: "khoi-dong",
        verdict: "CORRECT" as const,
    },
    {
        questionId: "q2",
        code: "KD_2",
        text: "Sông Hồng dài nhất",
        answer: "Hồng",
        answered: true,
        points: 0,
        roundId: "khoi-dong",
        verdict: null,
    },
]

function draw(onSubmit = vi.fn()) {
    renderWithProviders(
        <RegradeDialog
            playerName="An"
            rows={rows}
            loading={false}
            loadError={null}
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

describe("RegradeDialog — every question, grouped by round", () => {
    const spread = [
        {
            questionId: "q1",
            code: "KD_1",
            text: "Hà Nội là thủ đô",
            answer: "Hà Nội",
            answered: true,
            points: 10,
            roundId: "khoi-dong",
            verdict: null,
        },
        {
            questionId: "q2",
            code: "BP_3",
            text: "Tính diện tích tam giác",
            answer: "6 cm²",
            answered: false,
            points: null,
            roundId: "but-pha",
            verdict: null,
        },
    ]

    function drawSpread(onSubmit = vi.fn()) {
        renderWithProviders(
            <RegradeDialog
                playerName="An"
                rows={spread}
                loading={false}
                loadError={null}
                pending={false}
                error={null}
                onCancel={() => {}}
                onSubmit={onSubmit}
            />
        )
        return onSubmit
    }

    it("shows each question's code, text and answer under its round", async () => {
        drawSpread()
        const dialog = await screen.findByRole("dialog")

        expect(within(dialog).getByRole("heading", { name: /Khởi động/ })).toBeInTheDocument()
        expect(within(dialog).getByRole("heading", { name: /Bứt phá/ })).toBeInTheDocument()
        expect(within(dialog).getByText("KD_1")).toBeInTheDocument()
        expect(within(dialog).getByText("BP_3")).toBeInTheDocument()
        expect(within(dialog).getByText("Hà Nội là thủ đô")).toBeInTheDocument()
        expect(within(dialog).getByText(/Đáp án: 6 cm²/)).toBeInTheDocument()
    })

    it("takes corrections in fives only", async () => {
        const onSubmit = draw()
        const dialog = await screen.findByRole("dialog")

        await userEvent.click(within(dialog).getAllByRole("radio")[0])
        const delta = within(dialog).getByLabelText("Điểm (+/-)")

        await userEvent.type(delta, "3")
        expect(within(dialog).getByText(/bội số của 5/)).toBeInTheDocument()
        expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeDisabled()

        await userEvent.clear(delta)
        await userEvent.type(delta, "25")
        expect(within(dialog).queryByText(/bội số của 5/)).toBeNull()
        expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeEnabled()

        await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }))
        expect(onSubmit).toHaveBeenCalledWith("q1", 25, undefined)
    })

    it("accepts a zero delta only when it carries a verdict", async () => {
        const onSubmit = draw()
        const dialog = await screen.findByRole("dialog")

        await userEvent.click(within(dialog).getAllByRole("radio")[0])
        await userEvent.type(within(dialog).getByLabelText("Điểm (+/-)"), "0")
        expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeDisabled()

        await userEvent.click(within(dialog).getByRole("button", { name: "Sai" }))
        expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeEnabled()

        await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }))
        expect(onSubmit).toHaveBeenCalledWith("q1", 0, "INCORRECT")
    })

    it("tells an answered-but-ungraded question from one nobody touched", async () => {
        renderWithProviders(
            <RegradeDialog
                playerName="An"
                rows={[
                    {
                        questionId: "q1",
                        code: "KD_1",
                        text: "Đã trả lời, chưa chấm",
                        answer: "Hà Nội",
                        answered: true,
                        points: null,
                        roundId: "khoi-dong",
                        verdict: null,
                    },
                    {
                        questionId: "q2",
                        code: "KD_2",
                        text: "Chưa ai chạm",
                        answer: "Huế",
                        answered: false,
                        points: null,
                        roundId: "khoi-dong",
                        verdict: null,
                    },
                ]}
                loading={false}
                loadError={null}
                pending={false}
                error={null}
                onCancel={() => {}}
                onSubmit={vi.fn()}
            />
        )
        const dialog = await screen.findByRole("dialog")

        expect(within(dialog).getByText("chưa chấm")).toBeInTheDocument()
        expect(within(dialog).getByText("chưa trả lời")).toBeInTheDocument()
    })

    it("says a question nobody answered is unanswered, and still corrects it", async () => {
        const onSubmit = drawSpread()
        const dialog = await screen.findByRole("dialog")

        expect(within(dialog).getByText("chưa trả lời")).toBeInTheDocument()

        await userEvent.click(within(dialog).getAllByRole("radio")[1])
        await userEvent.type(within(dialog).getByLabelText("Điểm (+/-)"), "-5")
        await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }))

        expect(onSubmit).toHaveBeenCalledWith("q2", -5, undefined)
    })

    it("says it is still reading the questions before it lists any", async () => {
        renderWithProviders(
            <RegradeDialog
                playerName="An"
                rows={[]}
                loading
                loadError={null}
                pending={false}
                error={null}
                onCancel={() => {}}
                onSubmit={vi.fn()}
            />
        )

        expect(await screen.findByRole("status")).toHaveTextContent(/Đang tải câu hỏi/)
    })

    it("shows why the questions could not be read instead of an empty list", async () => {
        renderWithProviders(
            <RegradeDialog
                playerName="An"
                rows={[]}
                loading={false}
                loadError="Không đọc được câu hỏi của trận"
                pending={false}
                error={null}
                onCancel={() => {}}
                onSubmit={vi.fn()}
            />
        )

        expect(await screen.findByRole("alert")).toHaveTextContent(/Không đọc được câu hỏi/)
    })

    it("finds a question by its answer, not only by its text", async () => {
        drawSpread()
        const dialog = await screen.findByRole("dialog")

        await userEvent.type(within(dialog).getByLabelText("Tìm câu hỏi"), "cm²")

        expect(within(dialog).getByText("Tính diện tích tam giác")).toBeInTheDocument()
        expect(within(dialog).queryByText("Hà Nội là thủ đô")).toBeNull()
        expect(within(dialog).queryByRole("heading", { name: /Khởi động/ })).toBeNull()
    })
})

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
