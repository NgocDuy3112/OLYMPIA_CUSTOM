import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { StandardMatchControl } from "@/components/standard-match-control"
import { renderWithProviders } from "../helpers/render"
import type { MatchSummary } from "@/lib/tournament"

const TOURNAMENT = "t1"
const ENROLLED_URL = `GET /portal/tournaments/${TOURNAMENT}/players`
const RESULTS_URL = `GET /portal/tournaments/${TOURNAMENT}/matches/m1/results`
const SAVE_URL = `POST /portal/tournaments/${TOURNAMENT}/matches/m1/results`

const seat = (userId: string, seed: number) => ({ kind: "user" as const, userId, seed })

const match = (over: Partial<MatchSummary> = {}): MatchSummary => ({
    id: "m1",
    stageId: "phase-1",
    slot: null,
    label: "Trận 01",
    status: "FINISHED",
    scheduledAt: "2026-05-12T20:30:00.000Z",
    players: [seat("u1", 1), seat("u2", 2)],
    questions: [],
    assemblyRevision: 1,
    assembledAt: null,
    controllerId: null,
    controllerName: null,
    controllerActive: false,
    ...over,
} as MatchSummary)

const roster = {
    items: [
        { userId: "u1", displayName: "An", email: "an@example.test", emailVerified: true, group: null, enrolledAt: "" },
        { userId: "u2", displayName: "Bình", email: "binh@example.test", emailVerified: true, group: null, enrolledAt: "" },
    ],
}

const stored = {
    items: [
        { kind: "user", userId: "u1", totalScore: 220, rank: 2, roundScores: {} },
        { kind: "user", userId: "u2", totalScore: 260, rank: 1, roundScores: {} },
    ],
}

const draw = (routes: Record<string, { body: unknown; status?: number }> = {}) =>
    renderWithProviders(
        <MemoryRouter>
            <StandardMatchControl tournamentId={TOURNAMENT} match={match()} />
        </MemoryRouter>,
        { routes: { [ENROLLED_URL]: { body: roster }, [RESULTS_URL]: { body: stored }, ...routes } }
    )

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("a finished match's result", () => {
    it("stays read-only until the desk asks to correct it", async () => {
        draw({})

        expect(await screen.findByText(/Kết quả đã được ghi nhận/)).toBeInTheDocument()
        expect(screen.queryByRole("spinbutton")).toBeNull()
        expect(screen.getByRole("button", { name: "Sửa kết quả" })).toBeInTheDocument()
    })

    it("opens the totals it was closed with, so the correction starts from them", async () => {
        draw({})
        await userEvent.click(await screen.findByRole("button", { name: "Sửa kết quả" }))

        const an = await screen.findByLabelText("Điểm của An")
        const binh = screen.getByLabelText("Điểm của Bình")
        expect(an).toHaveValue(220)
        expect(binh).toHaveValue(260)
    })

    it("posts every seat, including the ones nobody edited", async () => {
        const { fetchMock } = draw({ [SAVE_URL]: { body: { id: "m1", status: "FINISHED" } } })
        await userEvent.click(await screen.findByRole("button", { name: "Sửa kết quả" }))

        const an = await screen.findByLabelText("Điểm của An")
        await userEvent.clear(an)
        await userEvent.type(an, "300")
        await userEvent.click(screen.getByRole("button", { name: "Lưu kết quả mới" }))

        const call = await vi.waitFor(() => {
            const found = fetchMock?.mock.calls.find(
                (entry) => `${entry[1]?.method ?? "GET"} ${String(entry[0])}` === SAVE_URL
            )
            if (!found) throw new Error("no save call yet")
            return found
        })
        const body = JSON.parse(String(call?.[1]?.body))
        const byId = new Map(body.totals.map((row: { userId: string; score: number }) => [row.userId, row.score]))
        expect(byId.get("u1")).toBe(300)
        expect(byId.get("u2")).toBe(260)
    })
})
