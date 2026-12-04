import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ResultsNav } from "@/App"

function draw(routes: Record<string, { body: unknown; status?: number }>) {
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const key = `${init?.method ?? "GET"} ${String(input)}`
        const route = routes[key]
        if (!route) throw new Error(`unexpected request: ${key}`)
        return {
            ok: route.status === undefined || (route.status >= 200 && route.status < 300),
            status: route.status ?? 200,
            statusText: "",
            json: async () => route.body,
        } as unknown as Response
    })
    vi.stubGlobal("fetch", mock)

    const client = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    render(
        <QueryClientProvider client={client}>
            <MemoryRouter>
                <ResultsNav />
            </MemoryRouter>
        </QueryClientProvider>,
    )
}

describe("ResultsNav — Vào trận", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it("opens the enter-match dialog and lists the seats, with no code to type", async () => {
        draw({
            "GET /api/tournaments": { body: { tournaments: [] } },
            "GET /api/auth/me": { body: { id: "u1", displayName: "An", role: "PLAYER" } },
            "GET /api/me/match": {
                body: {
                    items: [{
                        matchId: "m1",
                        label: "Bảng 1",
                        status: "UPCOMING",
                        scheduledAt: null,
                        slug: "aoc",
                        tournamentId: "t1",
                        tournamentName: "AOC 2026",
                    }],
                },
            },
        })

        const user = userEvent.setup()
        await user.click(await screen.findByRole("button", { name: "Vào trận" }))

        const dialog = await screen.findByRole("dialog")
        expect(within(dialog).getByText("AOC 2026")).toBeInTheDocument()
        expect(within(dialog).getByText(/Bảng 1/)).toBeInTheDocument()
        expect(within(dialog).queryByText("Mã phòng")).toBeNull()
        expect(within(dialog).queryByRole("textbox")).toBeNull()
    })

    it("says the operator assigns seats when the player has none", async () => {
        draw({
            "GET /api/tournaments": { body: { tournaments: [] } },
            "GET /api/auth/me": { body: { id: "u1", displayName: "An", role: "PLAYER" } },
            "GET /api/me/match": { body: { items: [] } },
        })

        const user = userEvent.setup()
        await user.click(await screen.findByRole("button", { name: "Vào trận" }))

        const dialog = await screen.findByRole("dialog")
        expect(await within(dialog).findByText(/ban điều hành sẽ xếp bạn vào trận/)).toBeInTheDocument()
    })
})
