import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import App from "@/App"

const AUDIENCE = "GET /api/spectate/tournaments/t1/matches/m1/live"
const LOBBY = "GET /api/spectate/tournaments/t1/matches/m1/lobby"
const RTC = "POST /api/spectate/tournaments/t1/matches/m1/rtc/token"

const waitingView = {
    matchId: "m1",
    roundId: "khoi-dong",
    version: 3,
    stage: "pending",
    open: [],
    table: [],
    hintAnswers: {},
    keywordDeadlineAt: null,
    keywordLength: 0,
    keywordKind: "letters",
    roundEnded: false,
}

function stubFetch(routes: Record<string, { body: unknown; status?: number }>) {
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const key = `${init?.method ?? "GET"} ${String(input)}`
        const route = routes[key]
        if (!route) throw new Error(`unexpected request: ${key}`)
        const { body, status = 200 } = route
        return {
            ok: status >= 200 && status < 300,
            status,
            statusText: "",
            json: async () => body,
        } as unknown as Response
    })
    vi.stubGlobal("fetch", mock)
    return mock
}

function renderAt(path: string) {
    window.history.replaceState(null, "", path)
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    return render(
        <QueryClientProvider client={client}>
            <App />
        </QueryClientProvider>
    )
}

afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState(null, "", "/")
})

describe("gameplay /tournaments/:id/matches/:id/audience", () => {
    it("renders the LED view without the player's session gate", async () => {
        stubFetch({ [AUDIENCE]: { body: waitingView } })
        renderAt("/tournaments/t1/matches/m1/audience")

        expect(await screen.findByText("Chờ lên sân khấu")).toBeInTheDocument()
        expect(screen.queryByText("Không tìm thấy trang")).toBeNull()
    })

    // The shape the backend returns before any round has started: a flat view the deck already
    // draws as its lobby, so "Theo dõi" opens the match instead of an error.
    const lineup = [
        { id: "u1", displayName: "Trần Minh An", points: 0, rank: 1 },
        { id: "u2", displayName: "Lê Bảo Châu", points: 0, rank: 2 },
        { id: "u3", displayName: "Nguyễn Gia Hân", points: 0, rank: 3 },
        { id: "u4", displayName: "Phạm Quốc Khánh", points: 0, rank: 4 },
    ]

    const lobbyView = {
        matchId: "m1",
        roundId: "",
        version: 0,
        stage: "waiting",
        open: [],
        table: lineup,
        roundEnded: false,
    }

    const lobbyDoc = {
        title: "Chung kết Olympia 2026",
        label: "Trận 3 — Bảng A",
        status: "LIVE",
        roundId: "khoi-dong",
        rounds: [
            { id: "khoi-dong", name: "Khởi động", status: "new" },
            { id: "giai-ma", name: "Giải mã", status: "new" },
        ],
        table: lineup.map((seat) => ({ id: seat.id, displayName: seat.displayName, points: seat.points, rank: seat.rank })),
        connected: [],
    }

    it("falls back to the lineup when the lobby document cannot be read", async () => {
        stubFetch({ [AUDIENCE]: { body: lobbyView }, [RTC]: { status: 503, body: { message: "rtc off" } } })
        renderAt("/tournaments/t1/matches/m1/audience")

        expect(await screen.findByText("Chờ lên sân khấu")).toBeInTheDocument()
        for (const seat of lineup) {
            expect(screen.getByText(seat.displayName)).toBeInTheDocument()
        }
        expect(screen.queryByText("Chưa có màn hình")).toBeNull()
    })

    it("paints the desk's lobby with the buttons taken off", async () => {
        stubFetch({
            [AUDIENCE]: { body: lobbyView },
            [LOBBY]: { body: lobbyDoc },
            [RTC]: { status: 503, body: { message: "rtc off" } },
        })
        renderAt("/tournaments/t1/matches/m1/audience")

        expect(await screen.findByText(lobbyDoc.title)).toBeInTheDocument()
        expect(screen.getByText(lobbyDoc.label)).toBeInTheDocument()
        for (const seat of lineup) {
            expect(screen.getByText(seat.displayName)).toBeInTheDocument()
        }
        expect(screen.queryByRole("button")).toBeNull()
    })

    it("says there is no screen instead of a blank stage", async () => {
        stubFetch({ [AUDIENCE]: { status: 404, body: { message: "no live round" } } })
        renderAt("/tournaments/t1/matches/m1/audience")

        expect(await screen.findByText("Chưa có màn hình")).toBeInTheDocument()
    })
})
