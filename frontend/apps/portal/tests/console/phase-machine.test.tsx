import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { Controller } from "@/console/controller"
import type { LobbyData, LiveResponse, RawLiveResponse } from "@/lib/live"
import { stubFetch } from "../helpers/render"


const T = "t1"
const M = "m1"
const LIVE = `GET /portal/tournaments/${T}/matches/${M}/live`
const LOBBY = `GET /portal/tournaments/${T}/matches/${M}/lobby`
const MATCHES = `GET /portal/tournaments/${T}/matches?limit=100`
const RTC = `POST /portal/tournaments/${T}/matches/${M}/rtc/token`
const ACTIONS = `POST /portal/tournaments/${T}/matches/${M}/live/actions`
const STATUS = `PATCH /portal/tournaments/${T}/matches/${M}/status`
const LIVE_PATH = `/portal/tournaments/${T}/matches/${M}/live`
const CONTROL_PATH = `/portal/tournaments/${T}/matches/${M}/live/control`
const ME = "GET /portal/auth/me"

function liveView(over: Partial<RawLiveResponse> = {}): RawLiveResponse {
    return {
        version: 7,
        roundId: "khoi-dong",
        state: {},
        questions: [],
        projection: {
            matchId: M,
            roundId: "khoi-dong",
            version: 7,
            stage: "phase2",
            open: [{ questionId: "q1", deadlineAt: null, question: null }],
            table: [{ id: "u1", displayName: "An", points: 10, rank: 1 }],
        } as LiveResponse["projection"],
        roundEnded: false,
        connected: [],
        controller: null,
        console: {
            stage: "phase2",
            ended: false,
            phase2Begun: true,
            phase2Closed: false,
            questionIndex: 2,
            questionCount: 12,
            attempt: 1,
            windowOpen: true,
            buzzerId: null,
            lockedOut: [],
        },
        ...over,
    }
}

function lobbyData(): LobbyData {
    return {
        title: "Tournament",
        label: "Match",
        status: "LIVE",
        roundId: null,
        rounds: [{ id: "khoi-dong", name: "Khởi động", status: "idle" }],
        table: [{ id: "u1", displayName: "An", points: 10, rank: 1 }],
        connected: [],
    } as unknown as LobbyData
}

function draw(routes: Record<string, { body: unknown; status?: number }> = {}) {
    const fetchMock = stubFetch({
        [LIVE]: { body: liveView() },
        [LOBBY]: { body: lobbyData() },
        [MATCHES]: { body: { items: [], total: 0, limit: 20, offset: 0 } },
        [RTC]: { body: { message: "not live" }, status: 409 },
        [ACTIONS]: { body: { version: 8 } },
        [ME]: {
            body: {
                id: "me1",
                username: "operator",
                displayName: "Operator",
                role: "OPERATOR",
                emailVerified: true,
                totpEnabled: false,
                avatarUrl: null,
            },
        },
        [`POST ${CONTROL_PATH}`]: { body: { id: "me1", name: "Operator", active: true } },
        ...routes,
    })
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    const view = render(
        <QueryClientProvider client={client}>
            <Controller tournamentId={T} matchId={M} />
        </QueryClientProvider>
    )
    return { fetchMock, client, ...view }
}

describe("the console's phase machine — which screen a phase draws", () => {
    it("says it is reading while the first live read is in flight", () => {
        vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})))
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        render(
            <QueryClientProvider client={client}>
                <Controller tournamentId={T} matchId={M} />
            </QueryClientProvider>
        )
        expect(screen.getByText("Đang tải vòng thi…")).toBeTruthy()
    })

    it("draws the round deck once a live view is in hand", async () => {
        draw()
        expect(await screen.findByRole("button", { name: "Về sảnh" })).toBeTruthy()
    })

    it("never asks for the tournament's match list", async () => {
        const { fetchMock } = draw()
        await screen.findByRole("button", { name: "Về sảnh" })

        const requested = fetchMock.mock.calls.map(([input, init]) => `${init?.method ?? "GET"} ${String(input)}`)
        expect(requested).not.toContain(MATCHES)
    })

    it("shows the waiting room when the read fails and the lobby answers", async () => {
        draw({ [LIVE]: { body: { message: "Trận chưa mở" }, status: 500 } })
        expect(await screen.findByRole("button", { name: /Khởi động · Riêng/ })).toBeInTheDocument()
    })

    it("asks for confirmation, then ends the match from the waiting room", async () => {
        const { fetchMock } = draw()
        const user = userEvent.setup()

        await user.click(await screen.findByRole("button", { name: "Về sảnh" }))
        await user.click(await screen.findByRole("button", { name: "Kết thúc trận đấu" }))
        expect(await screen.findByText("Kết thúc trận đấu?")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Kết thúc trận" }))
        await waitFor(() => {
            const call = fetchMock.mock.calls.find(
                ([url, init]) =>
                    init?.method === "PATCH" &&
                    String(url) === `/portal/tournaments/${T}/matches/${M}/status`
            )
            expect(call).toBeTruthy()
            expect(String(call?.[1]?.body)).toBe(JSON.stringify({ status: "FINISHED" }))
        })
    })

    it("hides the end button once the match is FINISHED", async () => {
        draw({ [LOBBY]: { body: { ...lobbyData(), status: "FINISHED" } } })
        const user = userEvent.setup()

        await user.click(await screen.findByRole("button", { name: "Về sảnh" }))
        await screen.findByRole("button", { name: /Khởi động · Riêng/ })

        expect(screen.queryByRole("button", { name: "Kết thúc trận đấu" })).toBeNull()
    })

    it("shows the error phase when the read fails and no lobby answers either", async () => {
        draw({
            [LIVE]: { body: { message: "Hỏng" }, status: 500 },
            [LOBBY]: { body: { message: "Hỏng" }, status: 500 },
        })
        expect(await screen.findByRole("alert")).toBeTruthy()
    })
})

describe("the lobby's scores — the same form as a round screen", () => {
    const MATCH_DETAIL_PATH = `/portal/tournaments/${T}/matches/${M}`
    const MATCH_DETAIL = `GET ${MATCH_DETAIL_PATH}`

    it("opens the question form, not a bare points box", async () => {
        const { fetchMock } = draw({ [MATCH_DETAIL]: { body: { id: M, questions: [] } } })
        const user = userEvent.setup()

        await user.click(await screen.findByRole("button", { name: "Về sảnh" }))
        await user.click(await screen.findByRole("button", { name: "Sửa điểm của An" }))

        expect(await screen.findByText("Sửa điểm câu trả lời")).toBeInTheDocument()
        expect(screen.queryByText("Điều chỉnh điểm")).toBeNull()
        // The form lists every question of the match, so it asks the match for them.
        await waitFor(() => {
            const asked = fetchMock.mock.calls.some(
                ([url, init]) =>
                    (init?.method ?? "GET") === "GET" && String(url) === MATCH_DETAIL_PATH
            )
            expect(asked).toBe(true)
        })
    })

    it("leaves the scores of an UPCOMING match read-only", async () => {
        draw({ [LOBBY]: { body: { ...lobbyData(), status: "UPCOMING" } } })
        const user = userEvent.setup()

        await user.click(await screen.findByRole("button", { name: "Về sảnh" }))
        await screen.findByRole("button", { name: /Khởi động · Riêng/ })

        expect(screen.queryByRole("button", { name: "Sửa điểm của An" })).toBeNull()
    })
})

describe("the console's phase machine — Về sảnh", () => {
    const liveReads = (fetchMock: ReturnType<typeof stubFetch>) =>
        fetchMock.mock.calls.filter(([url]) => String(url) === LIVE_PATH).length

    it("lands on the waiting room WITHOUT waiting for the engine to agree", async () => {
        const { fetchMock } = draw()
        const back = await screen.findByRole("button", { name: "Về sảnh" })
        const readsBefore = liveReads(fetchMock)

        await userEvent.click(back)

        expect(await screen.findByRole("heading", { level: 1, name: "Tournament" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Về sảnh" })).toBeNull()
        const sent = fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${String(url)}`)
        expect(sent).toContain(ACTIONS)
        expect(readsBefore).toBeGreaterThan(0)
    })

    it("stays on the waiting room even after the action re-reads the live view", async () => {
        const { fetchMock } = draw()
        await userEvent.click(await screen.findByRole("button", { name: "Về sảnh" }))
        const readsAfterClick = liveReads(fetchMock)

        await waitFor(() => expect(liveReads(fetchMock)).toBeGreaterThanOrEqual(readsAfterClick))
        expect(screen.getByRole("heading", { level: 1, name: "Tournament" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Về sảnh" })).toBeNull()
    })

    it("still offers the rounds navigator from the waiting room", async () => {
        draw()
        await userEvent.click(await screen.findByRole("button", { name: "Về sảnh" }))
        expect(await screen.findByRole("button", { name: /Khởi động · Chung/ })).toBeTruthy()
    })
})

describe("the waiting room before the match is LIVE", () => {
    it("is the ROUNDS navigator, not a lone start button", async () => {
        draw({ [LIVE]: { body: { message: "Trận chưa mở" }, status: 409 } })

        expect(await screen.findByRole("button", { name: /Khởi động · Riêng/ })).toBeInTheDocument()
        expect(screen.queryByRole("button", { name: /Bắt đầu trận/ })).toBeNull()
    })

    it("brings the match LIVE and starts the picked round in one gesture", async () => {
        const { fetchMock } = draw({
            [LIVE]: { body: { message: "Trận chưa mở" }, status: 409 },
            [STATUS]: { body: { id: M, status: "LIVE" } },
        })
        const base = fetchMock.getMockImplementation()!
        let wentLive = false
        fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
            const key = `${init?.method ?? "GET"} ${String(input)}`
            if (key === STATUS) wentLive = true
            if (key === LIVE && wentLive) {
                return { ok: true, status: 200, statusText: "", json: async () => liveView() } as unknown as Response
            }
            return base(input, init)
        })

        await userEvent.click(await screen.findByRole("button", { name: /Khởi động · Riêng/ }))

        await waitFor(() => {
            const call = fetchMock.mock.calls.find(([url, init]) => `${init?.method ?? "GET"} ${String(url)}` === STATUS)
            expect(call).toBeTruthy()
            expect(JSON.parse(String(call![1]?.body))).toEqual({ status: "LIVE" })
        })
        await waitFor(() => {
            const sent = fetchMock.mock.calls
                .filter(([url, init]) => `${init?.method ?? "GET"} ${String(url)}` === ACTIONS)
                .map(([, init]) => JSON.parse(String(init?.body)))
            expect(sent.length).toBeGreaterThan(0)
        })
    })

    it("shows why a start was refused, with the API's reasons", async () => {
        draw({
            [LIVE]: { body: { message: "Trận chưa mở" }, status: 409 },
            [STATUS]: {
                body: { message: "match m1 is not ready to go live", details: ["no questions assembled"] },
                status: 409,
            },
        })

        await userEvent.click(await screen.findByRole("button", { name: /Khởi động · Riêng/ }))
        expect(await screen.findByRole("alert")).toHaveTextContent(/no questions assembled/)
    })
})

describe("the console's single-controller lock", () => {
    it("runs the strip normally when no one else holds the match", async () => {
        draw()
        expect(await screen.findByRole("button", { name: "Về sảnh" })).toBeTruthy()
        expect(screen.queryByText(/Chế độ xem/)).toBeNull()
    })

    it("flips to a read-only banner when another operator holds an active lease", async () => {
        draw({
            [LIVE]: { body: liveView({ controller: { id: "other1", name: "Minh", active: true } }) },
        })
        expect(await screen.findByText(/Chế độ xem/)).toBeInTheDocument()
        expect(screen.getByText("Minh")).toBeInTheDocument()
        expect(screen.getByRole("button", { name: "Nhận quyền điều khiển" })).toBeTruthy()
        await waitFor(() => {
            expect(screen.queryByRole("button", { name: "Về sảnh" })).toBeNull()
        })
    })
})
