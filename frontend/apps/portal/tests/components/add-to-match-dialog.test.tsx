import { afterEach, describe, expect, it, vi } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useQuery } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { AddToMatchDialog } from "@/features/questions/view/AddToMatchDialog"
import type { BankQuestion } from "@/features/questions/model"
import { renderWithProviders } from "../helpers/render"

afterEach(() => {
    vi.unstubAllGlobals()
})

const row: BankQuestion = {
    id: "q1",
    kind: "TEXT",
    questionText: "Sự kiện nào diễn ra vào cuối tháng 4 năm 1975?",
    status: "PUBLISHED",
    tags: ["khoi-dong:chung"],
    payload: { acceptedAnswers: ["Giải phóng miền Nam"] },
    updatedAt: "2026-10-01T00:00:00.000Z",
}

const tournament = {
    id: "t1",
    name: "Mùa 2026",
    format: { competitorsPerMatch: 3, allowedCompetitorCounts: [3, 4] },
}

const match = { id: "m1", label: "Bảng 1", stageId: "s1", slot: 1, status: "UPCOMING", assemblyRevision: 3, questions: [] }

const ASSEMBLE_URL = "PATCH /portal/tournaments/t1/matches/m1/assemble"

function draw(detail: { body: unknown; status?: number }, onDone?: () => void) {
    return renderWithProviders(
        <AddToMatchDialog rows={[row]} onClose={() => {}} onDone={onDone} />,
        {
            routes: {
                "GET /portal/tournaments?limit=50&offset=0": { body: { items: [tournament], total: 1 } },
                "GET /portal/tournaments/t1/matches?limit=100": { body: { items: [match], total: 1 } },
                "GET /portal/questions/q1/usage": { body: { items: [] } },
                "GET /portal/tournaments/t1/matches/m1": detail,
                [ASSEMBLE_URL]: { body: { assemblyRevision: 8 } },
            },
        }
    )
}

const BANK_URL = "/portal/questions?limit=20&offset=0"

function BankProbe() {
    useQuery({
        queryKey: ["questions", "probe"],
        queryFn: () => api<{ items: BankQuestion[] }>(BANK_URL),
    })
    return null
}

function drawWithBank(detail: { body: unknown; status?: number }) {
    return renderWithProviders(
        <>
            <AddToMatchDialog rows={[row]} onClose={() => {}} />
            <BankProbe />
        </>,
        {
            routes: {
                "GET /portal/tournaments?limit=50&offset=0": { body: { items: [tournament], total: 1 } },
                "GET /portal/tournaments/t1/matches?limit=100": { body: { items: [match], total: 1 } },
                "GET /portal/questions/q1/usage": { body: { items: [] } },
                [BANK_URL]: { body: { items: [row], total: 1 } },
                "GET /portal/tournaments/t1/matches/m1": detail,
                [ASSEMBLE_URL]: { body: { assemblyRevision: 8 } },
            },
        }
    )
}

async function chooseMatch() {
    const user = userEvent.setup()
    await screen.findByRole("option", { name: tournament.name })
    await user.selectOptions(await screen.findByLabelText("Giải đấu"), "t1")
    await user.selectOptions(await screen.findByLabelText("Trận UPCOMING"), "m1")
    return user
}

describe("AddToMatchDialog — the revision it assembles against", () => {
    it("takes baseRevision from the match detail, never from the list", async () => {
        const { fetchMock } = draw({ body: { ...match, assemblyRevision: 7, assemblyEvents: [] } })
        const user = await chooseMatch()

        await user.click(screen.getByRole("button", { name: "Thêm vào trận" }))

        const call = await waitFor(() => {
            const found = fetchMock?.mock.calls.find(([url]) => String(url).endsWith("/assemble"))
            expect(found).toBeTruthy()
            return found
        })
        expect(JSON.parse(call?.[1]?.body as string).baseRevision).toBe(7)
    })

    it("reports the rows it put in the match, so the page can drop their ticks", async () => {
        const done = vi.fn()
        draw({ body: { ...match, assemblyRevision: 3, assemblyEvents: [] } }, done)
        const user = await chooseMatch()

        expect(done).not.toHaveBeenCalled()
        await user.click(screen.getByRole("button", { name: "Thêm vào trận" }))

        await waitFor(() => expect(done).toHaveBeenCalledTimes(1))
    })

    it("refreshes the bank's assignment chips the moment the dialog closes", async () => {
        // A page holding the bank list: the chips the desk reads are that list's rows, so a
        // fresh read is exactly the "reset tức thì" that was missing.
        const { fetchMock } = drawWithBank({ body: { ...match, assemblyRevision: 3, assemblyEvents: [] } })
        const listReads = () =>
            fetchMock!.mock.calls.filter(([url]) => String(url) === BANK_URL).length
        await waitFor(() => expect(listReads()).toBe(1))

        const user = await chooseMatch()
        await user.click(screen.getByRole("button", { name: "Thêm vào trận" }))

        await waitFor(() => expect(listReads()).toBe(2))
    })

    it("keeps the ticks when the assemble is refused", async () => {
        const done = vi.fn()
        renderWithProviders(
            <AddToMatchDialog rows={[row]} onClose={() => {}} onDone={done} />,
            {
                routes: {
                    "GET /portal/tournaments?limit=50&offset=0": { body: { items: [tournament], total: 1 } },
                    "GET /portal/tournaments/t1/matches?limit=100": { body: { items: [match], total: 1 } },
                    "GET /portal/questions/q1/usage": { body: { items: [] } },
                    "GET /portal/tournaments/t1/matches/m1": { body: { ...match, assemblyRevision: 3, assemblyEvents: [] } },
                    [ASSEMBLE_URL]: { status: 409, body: { message: "stale revision" } },
                },
            }
        )
        const user = await chooseMatch()

        await user.click(screen.getByRole("button", { name: "Thêm vào trận" }))

        await waitFor(() => expect(screen.getByText("stale revision")).toBeInTheDocument())
        expect(done).not.toHaveBeenCalled()
    })

    it("will not submit while the current revision is unknown", async () => {
        const { fetchMock } = draw({ status: 500, body: { message: "boom" } })
        const user = await chooseMatch()

        const submit = await screen.findByRole("button", { name: "Thêm vào trận" })
        await waitFor(() => expect(submit).toBeDisabled())
        await user.click(submit)

        expect(fetchMock?.mock.calls.some(([url]) => String(url).endsWith("/assemble"))).toBe(false)
        expect(within(screen.getByRole("dialog")).getByLabelText("Trận UPCOMING")).toHaveValue("m1")
    })
})

describe("AddToMatchDialog — a long selection", () => {
    it("keeps every question and the pickers in one dialog, with a count on the button", async () => {
        const rows: BankQuestion[] = Array.from({ length: 30 }, (_, index) => ({
            ...row,
            id: `q${index + 1}`,
            questionText: `Câu số ${index + 1}`,
        }))
        const routes: Record<string, { body: unknown }> = {
            "GET /portal/tournaments?limit=50&offset=0": { body: { items: [tournament], total: 1 } },
            "GET /portal/tournaments/t1/matches?limit=100": { body: { items: [match], total: 1 } },
        }
        for (const item of rows) {
            routes[`GET /portal/questions/${item.id}/usage`] = { body: { items: [] } }
        }
        renderWithProviders(
            <AddToMatchDialog rows={rows} onClose={() => {}} />,
            { routes }
        )

        const dialog = screen.getByRole("dialog")
        const list = within(dialog).getByLabelText("Các câu sẽ thêm")
        expect(within(list).getAllByRole("listitem")).toHaveLength(30)
        expect(within(dialog).getByLabelText("Giải đấu")).toBeInTheDocument()
        expect(within(dialog).getByLabelText("Trận UPCOMING")).toBeInTheDocument()
        expect(within(dialog).getByRole("button", { name: "Thêm vào trận" })).toHaveTextContent(
            "Thêm 30 câu"
        )
    })
})
