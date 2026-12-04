import { afterEach, describe, expect, it, vi } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { QuestionsPage } from "@/pages/QuestionsPage"
import { renderWithProviders, stubFetch } from "../helpers/render"

afterEach(() => {
    vi.unstubAllGlobals()
})

const draftRow = {
    id: "q1",
    kind: "TEXT",
    questionText: "Sự kiện nào diễn ra vào cuối tháng 4 năm 1975?",
    status: "DRAFT",
    payload: {
        acceptedAnswers: ["Giải phóng miền Nam"],
    },
    updatedAt: "2026-10-01T00:00:00.000Z",
}

const list = (items: unknown[], total = items.length) => ({ body: { items, total } })

function stubBank(extra: Record<string, { body: unknown; status?: number }> = {}) {
    return stubFetch({
        "GET /portal/auth/me": {
            body: { id: "u1", username: "ada", displayName: "Ada", role: "ADMIN", emailVerified: true, totpEnabled: true, avatarUrl: null },
        },
        "GET /portal/questions?limit=30&offset=0&bucket=khoi-dong": list([draftRow]),
        "GET /portal/questions/bucket-counts": { body: {} },
        "POST /portal/questions/media": {
            body: { url: "https://cdn.example/anh.png", type: "image" },
        },
        "POST /portal/questions": { body: { id: "q2" } },
        "PATCH /portal/questions/q1/status": { body: { ...draftRow, status: "PUBLISHED" } },
        ...extra,
    })
}

describe("QuestionsPage", () => {
    it("lists the bank with kind, status and the draft's actions", async () => {
        stubBank()
        renderWithProviders(<QuestionsPage />)

        expect(await screen.findByText(draftRow.questionText)).toBeInTheDocument()
        const row = screen.getByText(draftRow.questionText).closest("tr")!
        expect(within(row).getByText("TEXT")).toBeInTheDocument()
        expect(within(row).getByText("Bản nháp")).toBeInTheDocument()
        expect(within(row).getByRole("button", { name: /Đăng/ })).toBeInTheDocument()
        expect(within(row).getByRole("button", { name: "Xoá" })).toBeInTheDocument()
        expect(within(row).getByRole("button", { name: /Sửa/ })).toBeInTheDocument()
        expect(screen.queryByRole("button", { name: /Submit/ })).toBeNull() 
    })

    it("creates a TEXT question: dialog draft becomes the POST payload", async () => {
        const user = userEvent.setup()
        const fetchMock = stubBank()
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("button", { name: /Câu hỏi mới/ }))
        const dialog = await screen.findByRole("dialog")

        await user.type(within(dialog).getByLabelText("Câu hỏi"), "Thủ đô của Việt Nam là?")
        await user.type(within(dialog).getByLabelText(/Đáp án chấp nhận/), "Hà Nội\nHa Noi")
        await user.selectOptions(within(dialog).getByLabelText("Nhóm câu hỏi"), "khoi-dong:chung")

        await user.click(within(dialog).getByRole("button", { name: "Lưu" }))

        const post = fetchMock.mock.calls.find(
            ([url, init]) => url === "/portal/questions" && init?.method === "POST"
        )
        expect(post).toBeTruthy()
        const body = JSON.parse(post![1]?.body as string)
        expect(body).toEqual({
            kind: "TEXT",
            media: null,
            questionText: "Thủ đô của Việt Nam là?",
            payload: {
                acceptedAnswers: ["Hà Nội", "Ha Noi"],
            },
            tags: ["khoi-dong:chung"],
        })
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    })

    it("uploads media the moment a file is picked, and saves it with the question", async () => {
        const user = userEvent.setup()
        const fetchMock = stubBank()
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("button", { name: /Câu hỏi mới/ }))
        const dialog = await screen.findByRole("dialog")

        await user.type(within(dialog).getByLabelText("Câu hỏi"), "Có hình minh hoạ")
        await user.type(within(dialog).getByLabelText(/Đáp án chấp nhận/), "Đáp án")
        await user.selectOptions(within(dialog).getByLabelText("Nhóm câu hỏi"), "khoi-dong:chung")

        await user.upload(
            within(dialog).getByLabelText(/Tải ảnh/),
            new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "anh.png", {
                type: "image/png",
            })
        )

        await waitFor(() =>
            expect(
                fetchMock.mock.calls.some(([url]) => url === "/portal/questions/media")
            ).toBe(true)
        )
        expect(await within(dialog).findByRole("button", { name: /Gỡ media/ })).toBeInTheDocument()

        await user.click(within(dialog).getByRole("button", { name: "Lưu" }))

        const post = fetchMock.mock.calls.find(
            ([url, init]) => url === "/portal/questions" && init?.method === "POST"
        )
        expect(post).toBeTruthy()
        const body = JSON.parse(post![1]?.body as string)
        expect(body.media).toEqual({ url: "https://cdn.example/anh.png", type: "image" })
    })

    it("shows the server's reason when saving is refused (empty question)", async () => {
        const user = userEvent.setup()
        stubBank()
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("button", { name: /Câu hỏi mới/ }))
        const dialog = await screen.findByRole("dialog")

        expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeDisabled()
        expect(within(dialog).getByText("Chọn nhóm câu hỏi cho câu này.")).toBeInTheDocument()
    })

    it("publishes a draft with Publish → PATCH status", async () => {
        const user = userEvent.setup()
        const fetchMock = stubBank()
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("button", { name: /Đăng/ }))

        const patch = fetchMock.mock.calls.find(
            ([url, init]) => url === "/portal/questions/q1/status" && init?.method === "PATCH"
        )
        expect(patch).toBeTruthy()
        expect(JSON.parse(patch![1]?.body as string)).toEqual({ status: "PUBLISHED" })
        expect(await screen.findByText(draftRow.questionText)).toBeInTheDocument()
    })

    it("rolls a refused status change back to the cached row", async () => {
        const user = userEvent.setup()
        stubBank({
            "PATCH /portal/questions/q1/status": { body: { message: "cannot publish this question" }, status: 409 },
        })
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("button", { name: /Đăng/ }))

        expect(await screen.findByRole("alert")).toHaveTextContent("cannot publish this question")
        const row = screen.getByText(draftRow.questionText).closest("tr")!
        expect(within(row).getByText("Bản nháp")).toBeInTheDocument()
    })

    it("deletes through the confirm dialog with DELETE, not a status PATCH", async () => {
        const user = userEvent.setup()
        const fetchMock = stubBank({
            "DELETE /portal/questions/q1": { status: 204, body: undefined },
        })
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("button", { name: "Xoá" }))
        const dialog = await screen.findByRole("dialog")
        expect(within(dialog).getByText(/không khôi phục được/)).toBeInTheDocument()
        await user.click(within(dialog).getByRole("button", { name: "Xoá" }))

        const call = fetchMock.mock.calls.find(
            ([url, init]) => url === "/portal/questions/q1" && init?.method === "DELETE"
        )
        expect(call).toBeTruthy()
        expect(
            fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH")
        ).toBe(false)
    })

    it("drops the ticks once a bulk action has run, so the next one starts clean", async () => {
        const user = userEvent.setup()
        stubBank()
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("checkbox", { name: /^Chọn: / }))
        expect(await screen.findByText("1 câu đã chọn")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Đăng các câu đã chọn" }))

        await waitFor(() => expect(screen.queryByText(/câu đã chọn/)).toBeNull())
        expect(screen.getByRole("checkbox", { name: /^Chọn: / })).not.toBeChecked()
    })

    it("unticks a row that was just put into a match", async () => {
        const user = userEvent.setup()
        const published = { ...draftRow, status: "PUBLISHED", tags: ["khoi-dong:chung"] }
        stubBank({
            // The row action only offers a seat to a published question.
            "GET /portal/questions?limit=30&offset=0&bucket=khoi-dong": list([published]),
            "GET /portal/tournaments?limit=50&offset=0": {
                body: { items: [{ id: "t1", name: "Mùa 2026", format: {} }], total: 1 },
            },
            "GET /portal/tournaments/t1/matches?limit=100": {
                body: {
                    items: [{ id: "m1", label: "Bảng 1", stageId: "s1", slot: 1, status: "UPCOMING", assemblyRevision: 3, questions: [] }],
                    total: 1,
                },
            },
            "GET /portal/questions/q1/usage": { body: { items: [] } },
            "GET /portal/tournaments/t1/matches/m1": {
                body: { id: "m1", assemblyRevision: 3, questions: [], assemblyEvents: [] },
            },
            "PATCH /portal/tournaments/t1/matches/m1/assemble": { body: { assemblyRevision: 4 } },
        })
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("checkbox", { name: /^Chọn: / }))
        expect(await screen.findByText("1 câu đã chọn")).toBeInTheDocument()

        const row = screen.getByText(draftRow.questionText).closest("tr")!
        await user.click(within(row).getByRole("button", { name: "Thêm vào trận" }))
        const dialog = await screen.findByRole("dialog")
        await user.selectOptions(await within(dialog).findByLabelText("Giải đấu"), "t1")
        await user.selectOptions(await within(dialog).findByLabelText("Trận UPCOMING"), "m1")
        await user.click(within(dialog).getByRole("button", { name: "Thêm vào trận" }))

        await waitFor(() => expect(screen.queryByText(/câu đã chọn/)).toBeNull())
        expect(screen.getByRole("checkbox", { name: /^Chọn: / })).not.toBeChecked()
    })

    it("ticks every row on the page from the toolbar, and offers no group action", async () => {
        const user = userEvent.setup()
        stubBank()
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByRole("checkbox", { name: "Chọn tất cả câu đang hiện" }))

        expect(await screen.findByText("1 câu đã chọn")).toBeInTheDocument()
        expect(screen.queryByLabelText("Gắn nhóm cho các câu đã chọn")).toBeNull()
        expect(screen.queryByText("Gắn nhóm…")).toBeNull()

        await user.click(screen.getByRole("button", { name: "Bỏ chọn" }))
        expect(screen.queryByText("1 câu đã chọn")).toBeNull()
    })

    it("sends selected questions to the bulk endpoint once and reports the server's rows", async () => {
        const user = userEvent.setup()
        const fetchMock = stubBank({
            "POST /portal/questions/bulk": {
                body: {
                    action: "status",
                    total: 1,
                    affected: 0,
                    ids: [],
                    errors: [{ id: "q1", code: "VALIDATION", message: "cannot publish this question" }],
                },
                status: 400,
            },
        })
        renderWithProviders(<QuestionsPage />)

        await user.click(await screen.findByLabelText(`Chọn: ${draftRow.questionText}`))
        await user.click(screen.getByRole("button", { name: "Đăng các câu đã chọn" }))

        await waitFor(() =>
            expect(
                fetchMock.mock.calls.filter(([url]) => url === "/portal/questions/bulk")
            ).toHaveLength(1)
        )
        const call = fetchMock.mock.calls.find(([url]) => url === "/portal/questions/bulk")!
        expect(JSON.parse(call[1]?.body as string)).toEqual({
            action: "status",
            ids: ["q1"],
            status: "PUBLISHED",
        })
        expect(
            fetchMock.mock.calls.some(([url, init]) => url === "/portal/questions/q1/status" && init?.method === "PATCH")
        ).toBe(false)
        expect(await screen.findByText(/lỗi đầu: cannot publish this question/)).toBeInTheDocument()
    })

    it("shows assigned matches in the table column", async () => {
        const assignedRow = {
            ...draftRow,
            id: "q3",
            assignedMatches: [
                {
                    id: "m1",
                    tournamentId: "t1",
                    tournamentName: "AOC 2026",
                    label: "Vòng loại 1",
                    stageId: "Khoi-dong",
                    status: "UPCOMING",
                },
            ],
        }
        stubFetch({
            "GET /portal/auth/me": {
                body: { id: "u1", username: "ada", displayName: "Ada", role: "ADMIN", emailVerified: true, totpEnabled: true, avatarUrl: null },
            },
            "GET /portal/questions?limit=30&offset=0&bucket=khoi-dong": list([assignedRow]),
            "GET /portal/questions/bucket-counts": { body: {} },
        })
        renderWithProviders(<QuestionsPage />)

        expect(await screen.findByText("AOC 2026 - Vòng loại 1")).toBeInTheDocument()
        const row = screen.getByText(draftRow.questionText).closest("tr")!
        expect(within(row).getByText("AOC 2026 - Vòng loại 1")).toBeInTheDocument()
        expect(screen.queryByText("—")).toBeNull()
    })

})
