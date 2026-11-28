import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import App from "@/App"

/**
 * The portal's `/password` page. It must speak the PORTAL surface — the bug it was
 * born from (design-review H1/P2) was stubbing `GET /api/auth/me` here, which is the
 * gameplay route: the test stayed green while every operator got a 401.
 */
const PORTAL_ME = "GET /portal/auth/me"
const PORTAL_CHANGE = "POST /portal/auth/change-password"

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

const signedIn = {
    [PORTAL_ME]: {
        body: {
            id: "u1",
            username: "ngoc-duy",
            displayName: "Ngọc Duy",
            role: "OPERATOR",
            emailVerified: false,
            totpEnabled: true,
            avatarUrl: null,
            email: null,
            hasPassword: true,
            discordId: null,
        },
    },
}

afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState(null, "", "/")
})

describe("portal /password route", () => {
    it("renders the operator password screen instead of bouncing to /", async () => {
        stubFetch(signedIn)
        renderAt("/password?next=%2Fquestions")

        expect(await screen.findByLabelText("Mật khẩu mới")).toBeTruthy()
        expect(screen.getByLabelText("Nhập lại mật khẩu mới")).toBeTruthy()
        expect(screen.getByText(/Tối thiểu 12 ký tự/)).toBeTruthy()
    })

    it("submits to the PORTAL change-password route and keeps the operator signed in", async () => {
        const user = userEvent.setup()
        const fetchMock = stubFetch({
            ...signedIn,
            [PORTAL_CHANGE]: { body: { ok: true, displayName: "Ngọc Duy" } },
        })
        renderAt("/password?next=%2Fquestions")

        await user.type(await screen.findByLabelText("Mật khẩu ban điều hành cấp"), "old-password-1")
        await user.type(screen.getByLabelText("Mật khẩu mới"), "new-password-123")
        await user.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "new-password-123")
        await user.click(screen.getByRole("button", { name: "Đặt mật khẩu" }))

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalledWith(
                "/portal/auth/change-password",
                expect.objectContaining({ method: "POST" })
            )
        })
        const body = JSON.parse(
            String(
                (fetchMock.mock.calls.find(([url]) => String(url) === "/portal/auth/change-password") ??
                    [])[1]?.body
            )
        )
        expect(body).toEqual({
            currentPassword: "old-password-1",
            newPassword: "new-password-123",
        })
        // Never the gameplay twin — that is the surface mismatch that broke this page.
        expect(fetchMock).not.toHaveBeenCalledWith(
            "/api/auth/change-password",
            expect.anything()
        )
    })

    it("shows the login card when there is no portal session", async () => {
        stubFetch({
            [PORTAL_ME]: { body: { message: "Missing session cookie" }, status: 401 },
        })
        renderAt("/password?next=%2Fquestions")

        expect(await screen.findByRole("link", { name: "Đăng nhập" })).toBeTruthy()
        expect(screen.queryByLabelText("Mật khẩu mới")).toBeNull()
    })

    it("keeps the operator on the page when the current password is wrong", async () => {
        const user = userEvent.setup()
        stubFetch({
            ...signedIn,
            [PORTAL_CHANGE]: {
                body: { error: "Unauthorized", message: "Mật khẩu hiện tại không đúng." },
                status: 401,
            },
        })
        renderAt("/password?next=%2Fquestions")

        await user.type(await screen.findByLabelText("Mật khẩu ban điều hành cấp"), "wrong-password")
        await user.type(screen.getByLabelText("Mật khẩu mới"), "new-password-123")
        await user.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "new-password-123")
        await user.click(screen.getByRole("button", { name: "Đặt mật khẩu" }))

        expect(await screen.findByText("Mật khẩu hiện tại không đúng.")).toBeTruthy()
        expect(screen.getByLabelText("Mật khẩu mới")).toBeTruthy()
    })
})
