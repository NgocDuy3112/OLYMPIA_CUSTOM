import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { MatchesTab } from "@/components/matches-tab"
import { renderWithProviders } from "../helpers/render"
import type { TournamentDetail } from "@/lib/tournament"


const TOURNAMENT = "t1"
const ME_URL = "GET /portal/auth/me"
const MATCHES_URL = `GET /portal/tournaments/${TOURNAMENT}/matches?limit=100`
const ENROLLED_URL = `GET /portal/tournaments/${TOURNAMENT}/players`
const EJECT_URL = (matchId: string, userId: string) =>
    `DELETE /portal/tournaments/${TOURNAMENT}/matches/${matchId}/players/${userId}`

const tournament = {
    id: TOURNAMENT,
    format: { competitorsPerMatch: 3, allowedCompetitorCounts: [3, 4] },
} as unknown as TournamentDetail

const seat = (userId: string, seed: number) => ({ kind: "user" as const, userId, seed })

const match = (over: Partial<Record<string, unknown>> = {}) => ({
    id: "m1",
    stageId: "s1",
    slot: 1,
    label: "Bảng 1",
    status: "UPCOMING",
    scheduledAt: "2026-11-04T09:00:00.000Z",
    players: [seat("u1", 1), seat("u2", 2)],
    questions: [],
    controllerId: null,
    controllerName: null,
    controllerActive: false,
    ...over,
})

const roster = { items: [{ userId: "u1", displayName: "An", email: "an@example.test", emailVerified: true, group: null, enrolledAt: "" }] }

const me = (role: "ADMIN" | "OPERATOR") => ({
    body: { id: "u0", username: "root", displayName: "Root", role, emailVerified: true, totpEnabled: false, avatarUrl: null },
})

const draw = (
    routes: Record<string, { body: unknown; status?: number }>,
    role: "ADMIN" | "OPERATOR" = "ADMIN"
) =>
    renderWithProviders(
        <MemoryRouter>
            <MatchesTab tournamentId={TOURNAMENT} tournament={tournament} seats={4} />
        </MemoryRouter>,
        {
            routes: {
                [ME_URL]: me(role),
                [MATCHES_URL]: { body: { items: [match()], total: 1, limit: 100, offset: 0 } },
                [ENROLLED_URL]: { body: roster },
                ...routes,
            },
        }
    )

const callKey = (call: [RequestInfo | URL, RequestInit?]) =>
    `${call[1]?.method ?? "GET"} ${String(call[0])}`

const callOf = (fetchMock: ReturnType<typeof draw>["fetchMock"], key: string) =>
    fetchMock?.mock.calls.find((call) => callKey(call) === key)

describe("the match row as the door to its questions", () => {
    it("links the match name to the match page and says what is missing", async () => {
        draw({})

        const link = await screen.findByRole("link", { name: "Bảng 1" })
        expect(link).toHaveAttribute("href", `/tournaments/${TOURNAMENT}/matches/m1`)
        expect(screen.getByText("chưa có câu — nhấn để thêm")).toBeInTheDocument()
    })

    it("counts the questions once they are composed", async () => {
        draw({
            [MATCHES_URL]: {
                body: {
                    items: [match({ questions: [{ sourceId: "s1" }, { sourceId: "s2" }] })],
                    total: 1,
                    limit: 100,
                    offset: 0,
                },
            },
        })

        expect(await screen.findByText("2 câu hỏi")).toBeInTheDocument()
    })
})

describe("taking a seat back", () => {
    it("offers an eject on each seat of an UPCOMING match, and sends it", async () => {
        const { fetchMock } = draw({
            [EJECT_URL("m1", "u1")]: { status: 204, body: undefined },
        })

        const eject = await screen.findByRole("button", { name: "Gỡ An khỏi trận" })
        await userEvent.click(eject)

        await waitFor(() => expect(callOf(fetchMock!, EJECT_URL("m1", "u1"))).toBeTruthy())
    })

    it("still offers an eject once the match is under way — a seat is not the record", async () => {
        const { fetchMock } = draw({
            [MATCHES_URL]: { body: { items: [match({ status: "LIVE" })], total: 1, limit: 100, offset: 0 } },
            [EJECT_URL("m1", "u1")]: { status: 204, body: undefined },
        })

        const eject = await screen.findByRole("button", { name: "Gỡ An khỏi trận" })
        await userEvent.click(eject)

        await waitFor(() => expect(callOf(fetchMock!, EJECT_URL("m1", "u1"))).toBeTruthy())
    })
})

describe("seating a match that was made before the lineup was known", () => {
    const PATCH_URL = `PATCH /portal/tournaments/${TOURNAMENT}/matches/m1`
    const rosterOf = (...names: Array<[string, string]>) => ({
        items: names.map(([userId, displayName]) => ({
            userId, displayName, username: userId, email: null, discordId: null,
            group: null, enrolledAt: "",
        })),
    })

    it("adds a seat and keeps the ones already there", async () => {
        const { fetchMock } = draw({
            [ENROLLED_URL]: { body: rosterOf(["u1", "An"], ["u2", "Bình"], ["u3", "Chi"]) },
            [MATCHES_URL]: {
                body: { items: [match({ players: [seat("u1", 1)] })], total: 1, limit: 100, offset: 0 },
            },
            [PATCH_URL]: { body: match({ players: [seat("u1", 1), seat("u2", 2)] }) },
        })

        await userEvent.click(await screen.findByRole("button", { name: "Thêm thí sinh vào Bảng 1" }))
        const dialog = await screen.findByRole("dialog")
        await userEvent.selectOptions(within(dialog).getByLabelText("Thí sinh"), "u2")
        await userEvent.click(within(dialog).getByRole("button", { name: "Thêm ghế" }))

        await waitFor(() => expect(callOf(fetchMock!, PATCH_URL)).toBeTruthy())
        const sent = JSON.parse(String(callOf(fetchMock!, PATCH_URL)?.[1]?.body))
        expect(sent.players).toEqual([seat("u1", 1), seat("u2", 2)])
    })

    it("offers no seat once the match has filled up", async () => {
        draw({
            [MATCHES_URL]: {
                body: {
                    items: [match({
                        players: [seat("u1", 1), seat("u2", 2), seat("u3", 3), seat("u4", 4)],
                    })],
                    total: 1, limit: 100, offset: 0,
                },
            },
        })

        await screen.findByText("Bảng 1")
        expect(screen.queryByRole("button", { name: "Thêm thí sinh vào Bảng 1" })).toBeNull()
    })
})

describe("editing a match — its name and its lineup", () => {
    const PATCH_URL = `PATCH /portal/tournaments/${TOURNAMENT}/matches/m1`
    const rosterOf = (...names: Array<[string, string]>) => ({
        items: names.map(([userId, displayName]) => ({
            userId, displayName, username: userId, email: null, discordId: null,
            group: null, enrolledAt: "",
        })),
    })

    it("renames the match and reseats it in one PATCH", async () => {
        const { fetchMock } = draw({
            [ENROLLED_URL]: { body: rosterOf(["u1", "An"], ["u2", "Bình"], ["u3", "Chi"]) },
            [MATCHES_URL]: {
                body: { items: [match({ players: [seat("u1", 1)] })], total: 1, limit: 100, offset: 0 },
            },
            [PATCH_URL]: { body: match({ label: "Chung kết", players: [seat("u1", 1), seat("u3", 2)] }) },
        })

        await userEvent.click(await screen.findByRole("button", { name: "Chỉnh sửa trận Bảng 1" }))
        const dialog = await screen.findByRole("dialog")
        await userEvent.clear(within(dialog).getByLabelText("Tên trận"))
        await userEvent.type(within(dialog).getByLabelText("Tên trận"), "Chung kết")
        await userEvent.click(within(dialog).getByRole("button", { name: "Thêm ghế" }))
        await userEvent.selectOptions(within(dialog).getByLabelText("Ghế 2"), "u3")
        await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }))

        await waitFor(() => expect(callOf(fetchMock!, PATCH_URL)).toBeTruthy())
        expect(JSON.parse(String(callOf(fetchMock!, PATCH_URL)?.[1]?.body))).toEqual({
            label: "Chung kết",
            players: [seat("u1", 1), seat("u3", 2)],
        })
    })

    it("drops a seat when it is removed", async () => {
        const { fetchMock } = draw({
            [PATCH_URL]: { body: match({ players: [seat("u1", 1)] }) },
        })

        await userEvent.click(await screen.findByRole("button", { name: "Chỉnh sửa trận Bảng 1" }))
        const dialog = await screen.findByRole("dialog")
        await userEvent.click(within(dialog).getByRole("button", { name: "Bỏ ghế 2" }))
        await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }))

        await waitFor(() => expect(callOf(fetchMock!, PATCH_URL)).toBeTruthy())
        expect(JSON.parse(String(callOf(fetchMock!, PATCH_URL)?.[1]?.body))).toEqual({
            label: "Bảng 1",
            players: [seat("u1", 1)],
        })
    })

    it("offers no edit once the match has started — name and seats are frozen", async () => {
        draw({
            [MATCHES_URL]: { body: { items: [match({ status: "LIVE" })], total: 1, limit: 100, offset: 0 } },
        })

        await screen.findByText("Bảng 1")
        expect(screen.queryByRole("button", { name: "Chỉnh sửa trận Bảng 1" })).toBeNull()
    })
})

describe("deleting a match", () => {
    const DELETE_URL = (matchId: string) =>
        `DELETE /portal/tournaments/${TOURNAMENT}/matches/${matchId}`

    it("confirms, then DELETEs the match", async () => {
        const { fetchMock } = draw({ [DELETE_URL("m1")]: { status: 204, body: undefined } })

        await userEvent.click(await screen.findByRole("button", { name: "Xoá trận Bảng 1" }))
        const dialog = await screen.findByRole("dialog")
        await userEvent.click(within(dialog).getByRole("button", { name: "Xoá" }))

        await waitFor(() => expect(callOf(fetchMock!, DELETE_URL("m1"))).toBeTruthy())
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    })

    it("offers no delete to an operator — the endpoint is admin-only", async () => {
        const { fetchMock } = draw({}, "OPERATOR")

        expect(await screen.findByText("Bảng 1")).toBeInTheDocument()
        await waitFor(() => expect(callOf(fetchMock!, ME_URL)).toBeTruthy())
        expect(screen.queryByRole("button", { name: "Xoá trận Bảng 1" })).toBeNull()
    })

    it("deletes a match that is on air, once the dialog spells out the cost", async () => {
        const { fetchMock } = draw({
            [MATCHES_URL]: { body: { items: [match({ status: "LIVE" })], total: 1, limit: 100, offset: 0 } },
            [DELETE_URL("m1")]: { status: 204, body: undefined },
        })

        const remove = await screen.findByRole("button", { name: "Xoá trận Bảng 1" })
        expect(remove).toBeEnabled()
        await userEvent.click(remove)

        const dialog = await screen.findByRole("dialog")
        expect(within(dialog).getByText("Xoá trận đang diễn ra?")).toBeInTheDocument()
        expect(within(dialog).getByText(/dừng ngay lập tức/)).toBeInTheDocument()
        await userEvent.click(within(dialog).getByRole("button", { name: "Xoá" }))

        await waitFor(() => expect(callOf(fetchMock!, DELETE_URL("m1"))).toBeTruthy())
    })

    it("asks before deleting a finished match, and says the results go with it", async () => {
        draw({
            [MATCHES_URL]: { body: { items: [match({ status: "FINISHED" })], total: 1, limit: 100, offset: 0 } },
        })

        await userEvent.click(await screen.findByRole("button", { name: "Xoá trận Bảng 1" }))
        const dialog = await screen.findByRole("dialog")

        expect(within(dialog).getByText("Xoá trận đã kết thúc?")).toBeInTheDocument()
        expect(within(dialog).getByText(/kết quả của trận/)).toBeInTheDocument()
    })

    it("keeps the server's refusal in the dialog", async () => {
        draw({
            [DELETE_URL("m1")]: { status: 409, body: { message: "tournament is locked" } },
        })

        await userEvent.click(await screen.findByRole("button", { name: "Xoá trận Bảng 1" }))
        const dialog = await screen.findByRole("dialog")
        await userEvent.click(within(dialog).getByRole("button", { name: "Xoá" }))

        expect(await screen.findByRole("alert")).toHaveTextContent(/tournament is locked/)
        expect(screen.getByRole("dialog")).toBeInTheDocument()
    })
})

describe("the two doors: drive it, or watch it", () => {
    afterEach(() => {
        vi.restoreAllMocks()
        vi.unstubAllEnvs()
    })

    const listOf = (row: ReturnType<typeof match>) => ({
        body: { items: [row], total: 1, limit: 100, offset: 0 },
    })

    it("opens the audience screen on the gameplay host, in a new tab", async () => {
        // The base URL comes from configs/.env, which CI does not have — the test names
        // its own host instead of depending on a file that is not in the repo.
        vi.stubEnv("VITE_GAMEPLAY_BASE_URL", "https://gameplay.test")
        const open = vi.spyOn(window, "open").mockImplementation(() => null)
        draw({})

        await userEvent.click(await screen.findByRole("button", { name: "Theo dõi Bảng 1" }))

        expect(open).toHaveBeenCalledTimes(1)
        const [url, target] = open.mock.calls[0]
        expect(String(url)).toBe("https://gameplay.test/tournaments/t1/matches/m1/audience")
        expect(target).toBe("_blank")
    })

    it("says why the audience screen could not be opened instead of doing nothing", async () => {
        // No VITE_GAMEPLAY_BASE_URL: the build never learned the gameplay host, so the click
        // has no address to open. Before this it threw inside the handler and the button
        // looked dead.
        vi.stubEnv("VITE_GAMEPLAY_BASE_URL", "")
        const open = vi.spyOn(window, "open").mockImplementation(() => null)
        draw({})

        await userEvent.click(await screen.findByRole("button", { name: "Theo dõi Bảng 1" }))

        expect(open).not.toHaveBeenCalled()
        expect(await screen.findByRole("alert")).toHaveTextContent(/VITE_GAMEPLAY_BASE_URL/)
    })

    it("greys out the control button while another desk holds a live lease", async () => {
        draw({
            [MATCHES_URL]: listOf(
                match({ controllerId: "other", controllerName: "Minh", controllerActive: true })
            ),
        })

        const control = await screen.findByRole("button", { name: "Điều khiển Bảng 1" })
        expect(control).toBeDisabled()
        expect(control).toHaveAttribute("title", "Đang được Minh điều khiển")
        expect(screen.getByText("Minh đang điều khiển")).toBeInTheDocument()
        expect(screen.getByRole("button", { name: "Theo dõi Bảng 1" })).toBeEnabled()
    })

    it("lights the control button up once that lease went stale", async () => {
        draw({
            [MATCHES_URL]: listOf(
                match({ controllerId: "other", controllerName: "Minh", controllerActive: false })
            ),
        })

        expect(await screen.findByRole("button", { name: "Điều khiển Bảng 1" })).toBeEnabled()
        expect(screen.queryByText(/đang điều khiển/)).toBeNull()
    })

    it("keeps it enabled for the desk that already holds the match", async () => {
        draw({
            [MATCHES_URL]: listOf(
                match({ controllerId: "u0", controllerName: "Root", controllerActive: true })
            ),
        })

        expect(await screen.findByRole("button", { name: "Điều khiển Bảng 1" })).toBeEnabled()
    })
})
