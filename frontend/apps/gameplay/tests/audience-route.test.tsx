import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import App from "@/App"

const AUDIENCE = "GET /api/spectate/tournaments/t1/matches/m1/live"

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
        // Only the public spectate feed is stubbed: the route must not ask for a session.
        stubFetch({ [AUDIENCE]: { body: waitingView } })
        renderAt("/tournaments/t1/matches/m1/audience")

        expect(await screen.findByText("Chờ lên sân khấu")).toBeInTheDocument()
        expect(screen.queryByText("Không tìm thấy trang")).toBeNull()
    })

    it("says there is no screen instead of a blank stage", async () => {
        stubFetch({ [AUDIENCE]: { status: 404, body: { message: "no live round" } } })
        renderAt("/tournaments/t1/matches/m1/audience")

        expect(await screen.findByText("Chưa có màn hình")).toBeInTheDocument()
    })
})
