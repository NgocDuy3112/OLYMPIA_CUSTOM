import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const peers = new Map<string, { isMicOn: boolean; isAudioMuted: boolean }>()
vi.mock("@shared/lib/rtc", () => ({
    useSelfCam: () => ({
        micOn: true,
        deafen: false,
        camOn: false,
        video: null,
        status: "connected",
        error: null,
        mediaError: null,
        room: null,
        setSpeakGate: () => {},
        setAudioGate: () => {},
    }),
    useRtcPeerControls: () => peers,
    useRtcPeerTracks: () => new Map(),
    useSpectatorRoomRef: () => null,
}))

import { Rail } from "@shared/deck/rail"
import type { PlayerView } from "@shared/deck/types"

function view(over: Partial<PlayerView> = {}): PlayerView {
    return {
        matchId: "m1",
        roundId: "ve-dich",
        version: 1,
        stage: "phase2",
        open: [],
        table: [
            { id: "u1", displayName: "An", points: 30, rank: 1 },
            { id: "u2", displayName: "Bình", points: 20, rank: 2 },
        ],
        me: { pickedTiles: [], hintVerdicts: {} },
        hintAnswers: {},
        keywordDeadlineAt: null,
        keywordLength: 7,
        keywordKind: "letters",
        ...over,
    } as PlayerView
}

describe("player deck — the voice mark matches the console's", () => {
    it("marks the peer whose mic is closed and whose ear is deafened", () => {
        peers.clear()
        peers.set("u2", { isMicOn: false, isAudioMuted: true })

        const { container } = render(<Rail view={view()} myId="u1" />)

        const mark = screen.getByLabelText("Bình: tắt mic, tắt tiếng")
        expect(mark.querySelector(".lucide-mic-off")).not.toBeNull()
        expect(mark.querySelector(".lucide-volume-x")).not.toBeNull()
        expect(container.querySelectorAll("[aria-label*='tắt']")).toHaveLength(1)
    })

    it("leaves a healthy peer bare", () => {
        peers.clear()
        peers.set("u2", { isMicOn: true, isAudioMuted: false })

        const { container } = render(<Rail view={view()} myId="u1" />)

        expect(container.querySelector(".lucide-mic-off")).toBeNull()
    })

    it("draws the server voice map — the LED has no room to read peers from", () => {
        peers.clear()

        const withVoice = view({
            voice: {
                u2: { micOn: false, deafen: true },
            },
        })
        render(<Rail view={withVoice} myId={null} />)

        const mark = screen.getByLabelText("Bình: tắt mic, tắt tiếng")
        expect(mark.querySelector(".lucide-mic-off")).not.toBeNull()
        expect(mark.querySelector(".lucide-volume-x")).not.toBeNull()
    })

    it("lets the server map win over a stale peer handle", () => {
        peers.clear()
        peers.set("u2", { isMicOn: true, isAudioMuted: false })

        const withVoice = view({
            voice: {
                u2: { micOn: false, deafen: false },
            },
        })
        render(<Rail view={withVoice} myId="u1" />)

        expect(screen.getByLabelText("Bình: tắt mic")).toBeTruthy()
    })

    it("marks the player's own card from their broadcast, not from the peer map", () => {
        peers.clear()
        peers.set("u1", { isMicOn: false, isAudioMuted: true })

        const { container } = render(<Rail view={view()} myId="u1" />)

        expect(container.querySelector(".lucide-mic-off")).toBeNull()
    })
})
