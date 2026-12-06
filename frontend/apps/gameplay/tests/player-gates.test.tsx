import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"
import { PlayerGateScreen } from "@/components/player-gates"
import type { PlayerGate } from "@/lib/player-gate"
import type { PlayerModel } from "@/hooks/use-player-model"
import type { LobbyData } from "@shared/deck/types"


function model(over: Partial<PlayerModel> = {}): PlayerModel {
    return {
        myId: "u1",
        v: undefined,
        failureStatus: undefined,
        failureMessage: undefined,
        streamStatus: "idle",
        screen: "lobby",
        roundId: "",
        tiebreak: false,
        lobbyHint: "",
        lobby: { data: undefined } as unknown as PlayerModel["lobby"],
        retry: vi.fn(),
        ctx: null,
        render: null,
        ...over,
    }
}

const lobbyData = { label: "Trận 1", table: [], rounds: [], title: "Giải" } as unknown as LobbyData

function draw(gate: PlayerGate, over: Partial<PlayerModel> = {}) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
        <QueryClientProvider client={client}>
            <MemoryRouter>
                <PlayerGateScreen gate={gate} model={model(over)} />
            </MemoryRouter>
        </QueryClientProvider>
    )
}


describe("PlayerGateScreen — an expired session (401)", () => {
    it("says the session is gone and puts the LOGIN door right here", async () => {
        draw("unauthorized")
        expect(screen.getByText("Chưa vào trận")).toBeTruthy()
        expect(screen.getByText(/Phiên thí sinh đã hết hạn/)).toBeTruthy()
        const door = screen.getByRole("link", { name: "Đăng nhập" })
        expect(door.getAttribute("href")).toContain("/login?next=")
    })
})

describe("PlayerGateScreen — a seat that was taken back (403)", () => {
    it("says the seat is no longer theirs — ejected, or the wrong account", async () => {
        draw("not-seated")
        expect(screen.getByText("Không còn trong trận")).toBeTruthy()
        expect(screen.getByText(/Ghế của bạn đã bị gỡ khỏi trận này/)).toBeTruthy()
        expect(screen.getByRole("link", { name: "Đăng nhập" })).toBeTruthy()
    })

    it("does not offer a retry — retrying cannot fix the wrong seat", () => {
        draw("not-seated")
        expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull()
    })
})

describe("PlayerGateScreen — the match was erased (404)", () => {
    it("says the match is gone, and offers the way home instead of a retry", () => {
        draw("gone")
        expect(screen.getByText("Trận đã bị xoá")).toBeTruthy()
        expect(screen.getByText(/không còn trong giải/)).toBeTruthy()
        expect(screen.getByRole("link", { name: "Về trang chủ" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull()
    })
})

describe("PlayerGateScreen — the match is not LIVE (409)", () => {
    it("waits in the lobby when it answered", () => {
        draw("not-live", { lobby: { data: lobbyData } as unknown as PlayerModel["lobby"] })
        expect(screen.getByText(/Trận đấu sắp sửa diễn ra/)).toBeTruthy()
    })

    it("falls back to a gate with a retry while the lobby has not answered", () => {
        draw("not-live")
        expect(screen.getByText("Trận chưa bắt đầu")).toBeTruthy()
        expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy()
    })
})

describe("PlayerGateScreen — loading", () => {
    it("says what it is reading, and offers no retry without a failure", async () => {
        draw("loading")
        await waitFor(() => expect(screen.getByText("Đang tải…")).toBeTruthy())
        expect(screen.getByText("Đọc trạng thái vòng thi")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull()
    })

    it("shows the failure's message and a retry when the read failed", () => {
        draw("loading", { failureMessage: "Mất kết nối" })
        expect(screen.getByText("Mất kết nối")).toBeTruthy()
        expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy()
    })
})
