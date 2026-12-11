import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const video = {
    kind: "video",
    attach: () => document.createElement("video"),
    detach: () => {},
}
const peers = new Map([["u1", { video, isMicOn: true, isAudioMuted: false }]])

vi.mock("@shared/lib/rtc", () => ({
    useSelfCam: () => null,
    useRtcPeerControls: () => peers,
    useRtcPeerTracks: () => peers,
    useSpectatorRoomRef: () => ({}),
}))

import { Rail } from "@shared/deck/rail"
import type { PlayerView } from "@shared/deck/types"

function view(): PlayerView {
    return {
        matchId: "m1",
        roundId: "giai-ma",
        version: 2,
        stage: "hint",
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
    } as PlayerView
}

describe("the wall's seat rail takes the cameras the desk sees", () => {
    it("draws a camera for the seat whose peer publishes video", () => {
        const { container } = render(<Rail view={view()} myId={null} />)

        expect(screen.getByText("An")).toBeInTheDocument()
        expect(container.querySelectorAll("video")).toHaveLength(1)
    })

    it("keeps the initials for a seat with no camera", () => {
        const { container } = render(<Rail view={view()} myId={null} />)

        expect(container.querySelectorAll("video")).toHaveLength(1)
        expect(screen.getByText("Bình")).toBeInTheDocument()
    })
})
