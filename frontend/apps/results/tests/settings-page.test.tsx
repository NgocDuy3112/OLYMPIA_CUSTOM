import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import App from "@/App"
import { PlayerGateScreen } from "@/components/player-gates"
import { PlayerShell } from "@/components/player-shell"
import { PrivacyPage } from "@/pages/PrivacyPage"
import { ME_QUERY_KEY } from "@shared/session"

/**
 * jsdom has no hub behind the stream path, so a real WebSocket would refuse the
 * connection and the shell would swap the deck for the "Đang kết nối lại"
 * banner — the drop races the REST paint these tests assert on. A socket that
 * never opens and never closes keeps the shell painted from REST.
 */
class SilentSocket {
    static CONNECTING = 0
    static OPEN = 1
    readyState = SilentSocket.CONNECTING

    constructor(public url: string) {}

    send() {}

    close() {}
}

beforeEach(() => {
    vi.stubGlobal("WebSocket", SilentSocket)
})

afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState(null, "", "/")
})

const ME = "GET /api/auth/me"
const PATCH = "PATCH /api/auth/profile"

interface StubRoute {
    body: unknown | (() => unknown)
    status?: number
}

function stubFetch(routes: Record<string, StubRoute>) {
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const key = `${init?.method ?? "GET"} ${String(input)}`
        const route = routes[key]
        if (!route) throw new Error(`unexpected request: ${key}`)
        const { status = 200 } = route
        const body = typeof route.body === "function" ? (route.body as () => unknown)() : route.body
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

function sentBody(mock: ReturnType<typeof stubFetch>, key: string): unknown {
    const call = mock.mock.calls.find(([input, init]) => `${init?.method ?? "GET"} ${String(input)}` === key)
    if (!call) throw new Error(`no request was sent to ${key}`)
    return JSON.parse(String(call[1]?.body))
}

/** The fields the P1 change appends; the page must read them structurally. */
const playerMe = {
    id: "u1",
    username: "ngoc-duy",
    displayName: "Ngọc Duy",
    role: "PLAYER",
    emailVerified: false,
    totpEnabled: false,
    avatarUrl: null,
    email: "duy@example.com",
    discordId: "123456789012345678",
    hasPassword: true,
}

function renderApp(path: string) {
    window.history.replaceState(null, "", path)
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    const invalidate = vi.spyOn(client, "invalidateQueries")
    const view = render(
        <QueryClientProvider client={client}>
            <App />
        </QueryClientProvider>
    )
    return { ...view, client, invalidate }
}

describe("gameplay /settings — the page draws from me", () => {
    it("renders the three sections, one per editable concern", async () => {
        stubFetch({ [ME]: { body: playerMe } })
        renderApp("/settings")

        expect(await screen.findByRole("heading", { name: "Hồ sơ" })).toBeTruthy()
        expect(screen.getByRole("heading", { name: "Bảo mật" })).toBeTruthy()
        expect(screen.getByRole("heading", { name: "Discord" })).toBeTruthy()
        expect((screen.getByLabelText("Tên hiển thị") as HTMLInputElement).value).toBe("Ngọc Duy")
        expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("duy@example.com")
        expect((screen.getByLabelText("Discord ID") as HTMLInputElement).value).toBe(
            "123456789012345678"
        )
    })

    it("invites a signed-out player to log back in instead of drawing the forms", async () => {
        stubFetch({ [ME]: { body: { message: "Hết phiên" }, status: 401 } })
        renderApp("/settings")

        expect(await screen.findByText(/Phiên đăng nhập đã hết hạn/)).toBeTruthy()
        const door = screen.getByRole("link", { name: "Đăng nhập" })
        expect(door.getAttribute("href")).toContain("/login?next=%2Fsettings")
        expect(screen.queryByLabelText("Tên hiển thị")).toBeNull()
    })
})

describe("gameplay /settings — profile save", () => {
    it("PATCHes the trimmed name, invalidates ME_QUERY_KEY and says so", async () => {
        // A stubbed server: it stores what the PATCH carried, and the refetch
        // that ME_QUERY_KEY triggers is how the page learns it landed.
        let stored = playerMe.displayName
        const fetchMock = stubFetch({
            [ME]: { body: () => ({ ...playerMe, displayName: stored }) },
            [PATCH]: { body: () => ({ userId: "u1", displayName: stored, discordId: null, avatarUrl: null }) },
        })
        const { invalidate } = renderApp("/settings")

        const name = await screen.findByLabelText("Tên hiển thị")
        await userEvent.clear(name)
        await userEvent.type(name, "  Ngọc Duy B  ")
        // The body the server will read, applied before the response is drawn.
        fetchMock.mockImplementationOnce(async () => {
            stored = "Ngọc Duy B"
            return { ok: true, status: 200, statusText: "", json: async () => ({}) } as unknown as Response
        })
        await userEvent.click(screen.getByRole("button", { name: "Lưu tên" }))

        await waitFor(() => expect(sentBody(fetchMock, PATCH)).toEqual({ displayName: "Ngọc Duy B" }))
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ME_QUERY_KEY })
        expect((await screen.findByRole("status")).textContent).toBe("Đã lưu tên hiển thị.")
        await waitFor(() =>
            expect((screen.getByLabelText("Tên hiển thị") as HTMLInputElement).value).toBe("Ngọc Duy B")
        )
    })

    it("keeps the save button off until the name actually changes, and refuses an empty one", async () => {
        stubFetch({ [ME]: { body: playerMe } })
        renderApp("/settings")

        const button = (await screen.findByRole("button", { name: "Lưu tên" })) as HTMLButtonElement
        expect(button.disabled).toBe(true)

        await userEvent.clear(screen.getByLabelText("Tên hiển thị"))
        expect(screen.getByText("Tên hiển thị không được để trống.")).toBeTruthy()
        expect(button.disabled).toBe(true)
    })
})

describe("gameplay /settings — Discord", () => {
    it("validates the shape in the browser and sends nothing when it fails", async () => {
        stubFetch({ [ME]: { body: playerMe } })
        renderApp("/settings")

        const discord = await screen.findByLabelText("Discord ID")
        await userEvent.clear(discord)
        await userEvent.type(discord, "abc123")

        expect(screen.getByText("Discord ID là 15–30 chữ số.")).toBeTruthy()
        expect((screen.getByRole("button", { name: "Lưu Discord" }) as HTMLButtonElement).disabled).toBe(true)
    })

    it("turns a taken handle into a sentence about the other player, not a raw error", async () => {
        stubFetch({
            [ME]: { body: playerMe },
            [PATCH]: { status: 409, body: { statusCode: 409, error: "CONFLICT", message: "already belongs to u9" } },
        })
        renderApp("/settings")

        const discord = await screen.findByLabelText("Discord ID")
        await userEvent.clear(discord)
        await userEvent.type(discord, "999888777666555")
        await userEvent.click(screen.getByRole("button", { name: "Lưu Discord" }))

        expect(await screen.findByRole("alert")).toBeTruthy()
        expect(screen.getByText("Discord ID này đã thuộc về người khác.")).toBeTruthy()
    })

    it("clears the handle with null when the box is emptied", async () => {
        let stored: string | null = playerMe.discordId
        const fetchMock = stubFetch({
            [ME]: { body: () => ({ ...playerMe, discordId: stored }) },
            [PATCH]: { body: () => ({ userId: "u1", displayName: "Ngọc Duy", discordId: stored, avatarUrl: null }) },
        })
        renderApp("/settings")

        await userEvent.clear(await screen.findByLabelText("Discord ID"))
        fetchMock.mockImplementationOnce(async () => {
            stored = null
            return { ok: true, status: 200, statusText: "", json: async () => ({}) } as unknown as Response
        })
        await userEvent.click(screen.getByRole("button", { name: "Lưu Discord" }))

        await waitFor(() => expect(sentBody(fetchMock, PATCH)).toEqual({ discordId: null }))
        expect((await screen.findByRole("status")).textContent).toBe("Đã lưu Discord ID.")
    })
})

describe("gameplay /settings — the password branch follows hasPassword", () => {
    it("offers 'Đặt mật khẩu' to a Google account that has none yet", async () => {
        stubFetch({ [ME]: { body: { ...playerMe, hasPassword: false, email: null } } })
        renderApp("/settings")

        const door = await screen.findByRole("link", { name: "Đặt mật khẩu" })
        expect(door.getAttribute("href")).toBe("/password")
        expect(screen.getByText(/chưa có mật khẩu riêng/)).toBeTruthy()
        expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("")
        expect(screen.getByText("Chưa xác thực")).toBeTruthy()
    })

    it("offers 'Đổi mật khẩu' to an account that already has one", async () => {
        stubFetch({ [ME]: { body: playerMe } })
        renderApp("/settings")

        const door = await screen.findByRole("link", { name: "Đổi mật khẩu" })
        expect(door.getAttribute("href")).toBe("/password")
    })
})

describe("gameplay /settings — avatar upload", () => {
    function imageFile(name = "me.png", type = "image/png"): File {
        return new File([new Uint8Array([137, 80, 78, 71])], name, { type })
    }

    function hugeFile(): File {
        const file = imageFile("huge.png")
        Object.defineProperty(file, "size", { value: 3 * 1024 * 1024 })
        return file
    }

    it("refuses the wrong file type in the browser and sends nothing", async () => {
        const fetchMock = stubFetch({ [ME]: { body: playerMe } })
        renderApp("/settings")

        const picker = await screen.findByLabelText("Ảnh đại diện")
        // The browser's own picker filters by `accept`; a drop or a bypassed picker
        // does not, so the client-side check has to hold on its own.
        await userEvent.upload(picker, new File(["hello"], "notes.txt", { type: "text/plain" }), {
            applyAccept: false,
        })

        expect(screen.getByText(/phải là PNG, JPEG hoặc WebP/)).toBeTruthy()
        expect(fetchMock.mock.calls.map(([input, init]) => `${init?.method ?? "GET"} ${String(input)}`)).toEqual([
            "GET /api/auth/me",
        ])
    })

    it("refuses a file over 2 MB before spending the round trip", async () => {
        const fetchMock = stubFetch({ [ME]: { body: playerMe } })
        renderApp("/settings")

        await userEvent.upload(await screen.findByLabelText("Ảnh đại diện"), hugeFile())

        expect(screen.getByText("Ảnh đại diện tối đa 2 MB.")).toBeTruthy()
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it("POSTs the file as multipart, invalidates ME_QUERY_KEY and says so", async () => {
        const fetchMock = stubFetch({
            [ME]: { body: playerMe },
        })
        const avatarUrl = "https://s3.example/aoc/avatars/u1/abc.png"
        const { invalidate } = renderApp("/settings")

        const picker = await screen.findByLabelText("Ảnh đại diện")
        // The upload is the one request whose body is a FormData, not JSON.
        fetchMock.mockImplementationOnce(async (_input: RequestInfo | URL, init?: RequestInit) => {
            const form = init?.body as FormData
            return {
                ok: true,
                status: 200,
                statusText: "",
                json: async () => ({ avatarUrl, size: form.get("file") instanceof File ? 4 : 0 }),
            } as unknown as Response
        })

        await userEvent.upload(picker, imageFile())

        const call = await waitFor(() => {
            const found = fetchMock.mock.calls.find(
                ([input, init]) => `${init?.method ?? "GET"} ${String(input)}` === "POST /api/auth/avatar"
            )
            expect(found).toBeTruthy()
            return found!
        })
        const form = call[1]?.body as FormData
        expect(form).toBeInstanceOf(FormData)
        expect((form.get("file") as File).name).toBe("me.png")
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ME_QUERY_KEY })
        expect((await screen.findByRole("status")).textContent).toBe("Đã cập nhật ảnh đại diện.")
    })

    it("shows the server's refusal beside the picker instead of swallowing it", async () => {
        stubFetch({
            [ME]: { body: playerMe },
            "POST /api/auth/avatar": {
                status: 400,
                body: { statusCode: 400, error: "VALIDATION", message: "the avatar file is empty" },
            },
        })
        renderApp("/settings")

        await userEvent.upload(await screen.findByLabelText("Ảnh đại diện"), imageFile())

        expect(await screen.findByText("the avatar file is empty")).toBeTruthy()
    })
})

describe("gameplay /settings — clearing the avatar", () => {
    const withAvatar = { ...playerMe, avatarUrl: "https://s3.example/aoc/avatars/u1/old.png" }

    it("offers the button only when there is an avatar to clear", async () => {
        stubFetch({ [ME]: { body: playerMe } })
        renderApp("/settings")

        expect(await screen.findByLabelText("Ảnh đại diện")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Xoá ảnh đại diện" })).toBeNull()
    })

    it("DELETEs the avatar, invalidates ME_QUERY_KEY and says so", async () => {
        let stored: string | null = withAvatar.avatarUrl
        const fetchMock = stubFetch({
            [ME]: { body: () => ({ ...playerMe, avatarUrl: stored }) },
            "DELETE /api/auth/avatar": { body: () => ({ avatarUrl: stored }) },
        })
        const { invalidate } = renderApp("/settings")

        const button = await screen.findByRole("button", { name: "Xoá ảnh đại diện" })
        // The server clears the row before the answer is drawn; the refetch proves it.
        fetchMock.mockImplementationOnce(async () => {
            stored = null
            return { ok: true, status: 200, statusText: "", json: async () => ({ avatarUrl: null }) } as unknown as Response
        })
        await userEvent.click(button)

        expect(
            fetchMock.mock.calls.map(([input, init]) => `${init?.method ?? "GET"} ${String(input)}`)
        ).toContain("DELETE /api/auth/avatar")
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ME_QUERY_KEY })
        expect((await screen.findByRole("status")).textContent).toBe("Đã xoá ảnh đại diện.")
        await waitFor(() =>
            expect(screen.queryByRole("button", { name: "Xoá ảnh đại diện" })).toBeNull()
        )
    })

    it("shows a refused delete beside the button instead of swallowing it", async () => {
        stubFetch({
            [ME]: { body: withAvatar },
            "DELETE /api/auth/avatar": {
                status: 400,
                body: { statusCode: 400, error: "VALIDATION", message: "no avatar to clear" },
            },
        })
        renderApp("/settings")

        await userEvent.click(await screen.findByRole("button", { name: "Xoá ảnh đại diện" }))

        expect(await screen.findByText("no avatar to clear")).toBeTruthy()
    })
})

describe("the settings door", () => {
    it("sits in the lobby of a match that has not started", async () => {
        const M = "m1"
        stubFetch({
            [ME]: { body: playerMe },
            [`GET /api/matches/${M}/live`]: { status: 409, body: { message: "Trận chưa mở" } },
            [`GET /api/matches/${M}/lobby`]: {
                body: {
                    title: "Tournament",
                    label: "Match",
                    status: "UPCOMING",
                    roundId: "khoi-dong",
                    rounds: [{ id: "khoi-dong", name: "Khởi động", status: "pending" }],
                    table: [{ id: "u1", displayName: "Ngọc Duy", points: 0, rank: 1 }],
                    connected: ["u1"],
                },
            },
        })
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        render(
            <QueryClientProvider client={client}>
                <MemoryRouter>
                    <PlayerShell matchId={M} />
                </MemoryRouter>
            </QueryClientProvider>
        )

        const door = await screen.findByRole("link", { name: "Cài đặt tài khoản" })
        expect(door.getAttribute("href")).toBe("/settings")
    })

    it("is reachable from the 'match not open yet' card too", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        render(
            <QueryClientProvider client={client}>
                <MemoryRouter>
                    <PlayerGateScreen
                        gate="not-live"
                        model={{
                            myId: "u1",
                            v: undefined,
                            failureStatus: undefined,
                            failureMessage: undefined,
                            streamStatus: "idle",
                            screen: "lobby",
                            roundId: "",
                            tiebreak: false,
                            lobbyHint: "",
                            lobby: { data: undefined } as never,
                            retry: vi.fn(),
                            ctx: null,
                            render: null,
                        }}
                    />
                </MemoryRouter>
            </QueryClientProvider>
        )

        expect(await screen.findByRole("link", { name: "Cài đặt tài khoản" })).toBeTruthy()
    })
})

describe("privacy copy matches the registration that actually exists", () => {
    it("says contestants create their own account, and never promises a staff-issued password", async () => {
        render(
            <MemoryRouter>
                <PrivacyPage />
            </MemoryRouter>
        )

        expect(screen.getByText(/là tài khoản bạn tự tạo/)).toBeTruthy()
        expect(screen.getByText(/Ban tổ chức không tạo tài khoản/)).toBeTruthy()
        expect(screen.queryByText(/mật khẩu đầu tiên do ban điều hành cấp/)).toBeNull()
        expect(screen.queryByText(/Thí sinh không tự đăng ký/)).toBeNull()
    })
})
