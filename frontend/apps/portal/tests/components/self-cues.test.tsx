import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { ActionFlashContext } from "@shared/deck/action-flash"
import { PlayerCard } from "@shared/deck/rail-card-view"
import { SelfCueProvider } from "@shared/deck/self-cues"
import { selfCueSignals } from "@shared/deck/self-cue-signals"
import type { PlayerView } from "@shared/deck/types"

const view = (over: Partial<PlayerView> = {}): PlayerView =>
    ({
        me: {
            pickedTiles: [],
            hintVerdicts: {},
            keywordLocked: false,
            buzzer: null,
        },
        keyword: null,
        open: [],
        table: [],
        ...over,
    }) as unknown as PlayerView

const kinds = (signals: ReturnType<typeof selfCueSignals>) => signals.map((s) => s.kind)

describe("a contestant's own cues", () => {
    it("rings the bell when the view names this seat as the buzzer", () => {
        const signals = selfCueSignals(
            view({ me: { ...view().me, buzzer: "u1" }, open: [{ questionId: "q7" }] as PlayerView["open"] }),
            "u1",
        )

        const buzz = signals.filter((s) => s.kind === "buzz")
        expect(buzz).toHaveLength(1)
        expect(buzz[0].seatId).toBe("u1")
        expect(buzz[0].key).toBe("q7:u1")
    })

    it("stays quiet for somebody else's bell", () => {
        const signals = selfCueSignals(
            view({ me: { ...view().me, buzzer: "u2" }, open: [{ questionId: "q7" }] as PlayerView["open"] }),
            "u1",
        )
        expect(kinds(signals)).not.toContain("buzz")
    })

    it("says a keyword landed once the deck locks the box", () => {
        const signals = selfCueSignals(
            view({
                me: { ...view().me, keywordLocked: true },
                keyword: { questionId: "kw", question: null },
            }),
            "u1",
        )

        const handIn = signals.filter((s) => s.kind === "keyword-submitted")
        expect(handIn).toHaveLength(1)
        expect(handIn[0].key).toBe("kw")
    })

    it("says nothing while the keyword is still being typed", () => {
        const signals = selfCueSignals(view({ keyword: { questionId: "kw", question: null } }), "u1")
        expect(signals).toEqual([])
    })

    it("shows no cue when the seat has no session", () => {
        const signals = selfCueSignals(
            view({ me: { ...view().me, buzzer: "u1" }, open: [{ questionId: "q7" }] as PlayerView["open"] }),
            null,
        )
        expect(signals).toEqual([])
    })
})

describe("the seat card a contestant sees", () => {
    it("plays this seat's cue on its own card, with the ring every cue draws", () => {
        const card = { id: "u1", name: "An", points: 0, state: "waiting" as const }
        render(
            <ActionFlashContext.Provider
                value={{ kind: "buzz", detail: null, seatId: "u1", seq: 1 }}
            >
                <PlayerCard card={card} />
            </ActionFlashContext.Provider>,
        )

        const cue = screen.getByRole("status")
        expect(cue.querySelector(".lucide-bell")).not.toBeNull()
        expect(cue.querySelector(".flash-ring-draw")).not.toBeNull()
        expect(cue.getAttribute("aria-label")).toBe("Bấm chuông")
    })

    it("steps the name and the score aside while the ring plays", () => {
        const card = { id: "u1", name: "An", points: 40, state: "waiting" as const }
        render(
            <ActionFlashContext.Provider
                value={{ kind: "buzz", detail: null, seatId: "u1", seq: 1 }}
            >
                <PlayerCard card={card} />
            </ActionFlashContext.Provider>,
        )

        // The ring owns the card for the beat: the name is faded out under it, the way it
        // is under a verdict mark — never drawn over.
        expect(screen.getByText("An").closest(".contents-faded")).not.toBeNull()
        expect(screen.getByRole("status").closest(".contents-faded")).toBeNull()
    })

    it("draws no ring on a card the cue does not belong to", () => {
        const card = { id: "u2", name: "Bình", points: 0, state: "waiting" as const }
        render(
            <ActionFlashContext.Provider
                value={{ kind: "buzz", detail: null, seatId: "u1", seq: 1 }}
            >
                <PlayerCard card={card} />
            </ActionFlashContext.Provider>,
        )

        expect(screen.queryByRole("status")).toBeNull()
    })

    it("mounts the provider without a view", () => {
        render(
            <SelfCueProvider view={undefined} myId={null}>
                <span>stage</span>
            </SelfCueProvider>,
        )
        expect(screen.getByText("stage")).toBeInTheDocument()
        expect(screen.queryByRole("status")).toBeNull()
    })
})
