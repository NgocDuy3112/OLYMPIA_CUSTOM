import { afterEach, describe, expect, it, vi } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"

import { PortalShell } from "@/components/portal-shell"
import { renderWithProviders, stubFetch } from "../helpers/render"

afterEach(() => {
    vi.unstubAllGlobals()
})

const me = (role: "ADMIN" | "OPERATOR") => ({
    body: {
        id: "u1",
        username: "ada",
        displayName: "Ada Lovelace",
        role,
        emailVerified: true,
        totpEnabled: true,
        avatarUrl: null,
    },
})

function renderShell(path: string) {
    return renderWithProviders(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route element={<PortalShell />}>
                    <Route path="/" element={<p>list page</p>} />
                    <Route path="/questions" element={<p>questions page</p>} />
                    <Route path="/mcp-keys" element={<p>keys page</p>} />
                    <Route path="/operators" element={<p>operators page</p>} />
                    <Route path="/tournaments/:tournamentId" element={<p>tournament page</p>} />
                    <Route path="/tournaments/:tournamentId/matches/:matchId" element={<p>match page</p>} />
                </Route>
            </Routes>
        </MemoryRouter>
    )
}

describe("PortalShell", () => {
    it("shows the feature nav, the child page and the signed-in user", async () => {
        stubFetch({ "GET /portal/auth/me": me("ADMIN") })
        renderShell("/")

        expect(await screen.findByText("list page")).toBeInTheDocument()
        expect(screen.getByText("Giải đấu")).toBeInTheDocument()
        expect(screen.getByText("Thí sinh")).toBeInTheDocument()
        expect(screen.getByText("Câu hỏi")).toBeInTheDocument()
        expect(screen.getByText("Khoá MCP")).toBeInTheDocument()
        expect(await screen.findByText("Người vận hành")).toBeInTheDocument()
        expect(screen.getByRole("button", { name: /Đăng xuất/ })).toBeInTheDocument()
    })

    it("hides the Operators item from a non-admin", async () => {
        stubFetch({ "GET /portal/auth/me": me("OPERATOR") })
        renderShell("/")

        expect(await screen.findByText("Câu hỏi")).toBeInTheDocument()
        expect(screen.queryByText("Người vận hành")).toBeNull()
    })

    it("marks the nav item of the open page as current", async () => {
        stubFetch({ "GET /portal/auth/me": me("ADMIN") })
        renderShell("/questions")

        expect(await screen.findByText("questions page")).toBeInTheDocument()
        expect(screen.getByRole("link", { name: "Câu hỏi" })).toHaveAttribute("aria-current", "page")
        expect(screen.getByRole("link", { name: "Giải đấu" })).not.toHaveAttribute("aria-current")
    })

    it("shows NO context block on a match page either (removed — the page itself is the context)", async () => {
        stubFetch({
            "GET /portal/auth/me": me("ADMIN"),
        })
        renderShell("/tournaments/t1/matches/m1")

        expect(await screen.findByText("match page")).toBeInTheDocument()
        expect(screen.queryByText("Slot 2 · Match")).toBeNull()
        expect(screen.queryByText(/LIVE/)).toBeNull()
        expect(screen.queryByRole("link", { name: /t1/ })).toBeNull()
    })

    it("shows no context block on the tournament page (its breadcrumb does the job)", async () => {
        stubFetch({ "GET /portal/auth/me": me("ADMIN") })
        renderShell("/tournaments/t1")

        expect(await screen.findByText("tournament page")).toBeInTheDocument()
        expect(screen.queryByText(/LIVE/)).toBeNull()
        expect(screen.queryByText(/t1/)).toBeNull()
    })

    it("signs out through the portal endpoint", async () => {
        const user = userEvent.setup()
        const fetchMock = stubFetch({
            "GET /portal/auth/me": me("ADMIN"),
            "POST /portal/auth/logout": { body: { ok: true } },
        })
        renderShell("/")

        await user.click(await screen.findByRole("button", { name: /Đăng xuất/ }))

        expect(
            fetchMock.mock.calls.some(
                ([url, init]) => url === "/portal/auth/logout" && init?.method === "POST"
            )
        ).toBe(true)
        expect(
            fetchMock.mock.calls.some(
                ([url, init]) => url === "/api/auth/logout" && init?.method === "POST"
            )
        ).toBe(false)
    })
})
