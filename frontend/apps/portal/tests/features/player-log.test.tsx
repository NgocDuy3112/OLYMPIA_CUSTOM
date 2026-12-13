import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PlayerLogPanel } from "@/features/player-log/PlayerLogPanel"
import { renderWithProviders } from "../helpers/render"

const T = "t1"
const LOG = `GET /portal/tournaments/${T}/matches/m1/player-log?limit=500`
const LOG_BY_SEAT = `GET /portal/tournaments/${T}/matches/m1/player-log?userId=u1&limit=500`
const ENROLLED = `GET /portal/tournaments/${T}/players`

const enrolled = {
    items: [
        { userId: "u1", displayName: "An", email: "an@example.test", emailVerified: true, group: null, enrolledAt: "" },
        { userId: "u2", displayName: "Bình", email: "binh@example.test", emailVerified: true, group: null, enrolledAt: "" },
    ],
}

const row = (seq: number, over: Record<string, unknown>) => ({
    seq,
    userId: "u1",
    roundId: "giai-ma",
    questionId: "q1",
    kind: "draft",
    payload: { text: "" },
    clientAt: null,
    at: `2026-05-12T20:30:0${seq % 10}.000Z`,
    ...over,
})

const draw = (routes: Record<string, { body: unknown; status?: number }> = {}) =>
    renderWithProviders(
        <MemoryRouter>
            <PlayerLogPanel
                tournamentId={T}
                matchId="m1"
                seats={[{ id: "u1" }, { id: "u2" }]}
                live={false}
            />
        </MemoryRouter>,
        { routes: { [ENROLLED]: { body: enrolled }, [LOG]: { body: { items: [] } }, ...routes } }
    )

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("the contestant log panel", () => {
    it("draws the trace in order, with names from the roster", async () => {
        draw({
            [LOG]: {
                body: {
                    items: [
                        row(1, { kind: "focus" }),
                        row(2, { payload: { text: "con ng" } }),
                        row(3, { payload: { text: "" } }),
                        row(4, { kind: "click", payload: { label: "Bấm chuông" } }),
                    ],
                },
            },
        })

        expect(await screen.findByText("con ng")).toBeInTheDocument()
        expect(screen.getByText("Bấm chuông")).toBeInTheDocument()
        expect(screen.getAllByText("An")).not.toHaveLength(0)
        expect(screen.getByText("Quay lại cửa sổ")).toBeInTheDocument()
    })

    it("shows a draft that was erased as an empty line", async () => {
        draw({ [LOG]: { body: { items: [row(1, { payload: { text: "hà nội" } }), row(2, { payload: { text: "" } })] } } })

        expect(await screen.findByText("hà nội")).toBeInTheDocument()
        expect(screen.getByText("(trống)")).toBeInTheDocument()
    })

    it("filters by contestant", async () => {
        const { fetchMock } = draw({ [LOG_BY_SEAT]: { body: { items: [row(1, { payload: { text: "của An" } })] } } })

        await screen.findByText(/Chưa có hoạt động nào/)
        await userEvent.selectOptions(screen.getByLabelText("Lọc theo thí sinh"), "u1")

        expect(await screen.findByText("của An")).toBeInTheDocument()
        const asked = fetchMock?.mock.calls.some(
            (call) => `${call[1]?.method ?? "GET"} ${String(call[0])}` === LOG_BY_SEAT
        )
        expect(asked).toBe(true)
    })

    it("says what is missing when nothing was recorded", async () => {
        draw()

        const empty = await screen.findByText(/Chưa có hoạt động nào/)
        expect(within(empty).queryByRole("list")).toBeNull()
    })
})
