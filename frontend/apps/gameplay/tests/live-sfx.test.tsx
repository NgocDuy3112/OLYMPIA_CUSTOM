import type { ReactNode } from "react"
import { act, renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { playSfx, stopSfx } from "@shared/lib/sfx"
import { useLiveHub, type LiveView } from "@/lib/live"

// The screen plays whatever cue the server fans out — the lib itself is covered by
// portal's sfx tests, so this file only pins the frame → speaker wiring.
vi.mock("@shared/lib/sfx", () => ({
    playSfx: vi.fn(),
    stopSfx: vi.fn(),
}))

const HANDSHAKE_ACK = {}

class FakeSocket {
    static all: FakeSocket[] = []
    static OPEN = 1
    readyState = 0
    sent: string[] = []
    onopen: ((event: Event) => void) | null = null
    onmessage: ((event: MessageEvent) => void) | null = null
    onclose: ((event: CloseEvent) => void) | null = null

    constructor(public url: string) {
        FakeSocket.all.push(this)
    }

    send(data: string) {
        this.sent.push(data)
    }

    close() {
        if (this.readyState === 3) return
        this.readyState = 3
        this.onclose?.({ code: 1000 } as CloseEvent)
    }

    open() {
        this.readyState = FakeSocket.OPEN
        this.onopen?.(new Event("open"))
    }

    push(payload: unknown) {
        this.onmessage?.({ data: `${JSON.stringify(payload)}\u001e` } as MessageEvent)
    }
}

const last = () => FakeSocket.all[FakeSocket.all.length - 1]

function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const { unmount } = renderHook(() => useLiveHub("m1", true), { wrapper })
    act(() => {
        last().open()
        last().push(HANDSHAKE_ACK)
    })
    return {
        // The hub delivers every server envelope the way SignalR wraps it: one
        // `{ target: "message", arguments: [envelope] }` frame per message.
        push: (envelope: unknown) =>
            act(() => last().push({ target: "message", arguments: [envelope] })),
        cached: () => client.getQueryData(["live", "m1"]),
        unmount,
    }
}

beforeEach(() => {
    FakeSocket.all = []
    vi.clearAllMocks()
    vi.stubGlobal("WebSocket", FakeSocket)
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("useLiveHub — the room's speaker", () => {
    it("plays the cue the server pushed", () => {
        const hub = setup()
        hub.push({ v: 1, type: "sfx", data: { name: "vd_buzz.mp3", url: "https://s3.example/sfx/vd_buzz.mp3" } })

        expect(playSfx).toHaveBeenCalledTimes(1)
        expect(playSfx).toHaveBeenCalledWith("https://s3.example/sfx/vd_buzz.mp3")
        expect(stopSfx).not.toHaveBeenCalled()
        hub.unmount()
    })

    it("stops the room's sound on a stop frame", () => {
        const hub = setup()
        hub.push({ v: 1, type: "sfx", data: { stop: true } })

        expect(stopSfx).toHaveBeenCalledTimes(1)
        expect(playSfx).not.toHaveBeenCalled()
        hub.unmount()
    })

    it("an empty sfx frame plays nothing", () => {
        const hub = setup()
        hub.push({ v: 1, type: "sfx", data: {} })

        expect(playSfx).not.toHaveBeenCalled()
        expect(stopSfx).not.toHaveBeenCalled()
        hub.unmount()
    })

    it("a view frame paints the view and stays silent", () => {
        const hub = setup()
        hub.push({
            v: 1,
            type: "view",
            at: "2026-01-01T00:00:00.000Z",
            data: {
                view: {
                    matchId: "m1",
                    roundId: "ve-dich",
                    version: 7,
                    stage: "phase2",
                    open: [],
                    table: [],
                    me: { pickedTiles: [], hintVerdicts: {} },
                    hintAnswers: {},
                    keywordDeadlineAt: null,
                    keywordLength: 0,
                    keywordKind: "letters",
                } as LiveView,
            },
        })

        expect(playSfx).not.toHaveBeenCalled()
        expect(stopSfx).not.toHaveBeenCalled()
        expect(hub.cached()).toMatchObject({ version: 7 })
        hub.unmount()
    })
})
