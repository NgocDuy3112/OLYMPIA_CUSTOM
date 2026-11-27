import { expect, it, describe } from "vitest"
import { screen } from "@testing-library/react"

import type { VeDichConsole } from "@/lib/live"
import { renderRound, veDichMc } from "../../helpers/stage-facts"

// An ASSIGN race is resolved once its clock is spent. The server says so in
// `capabilities.canResolve`, but a clock running out pushes no view: the flag the
// console holds is the one from before the deadline. The countdown this console
// already ticks settles the race instead.
describe("Về đích — a spent race clock settles the turn without a push", () => {
    const duel = (over: Partial<VeDichConsole> = {}) => veDichMc({
        phase: 2, openStage: "buzz", clockStarted: true,
        power: "ASSIGN", assignedToId: "u2",
        ...over,
    })
    const spent = { open: [{ questionId: "q1", deadlineAt: "2026-01-01T00:00:00.000Z", question: null }] }
    const running = { open: [{ questionId: "q1", deadlineAt: "2026-01-01T00:00:30.000Z", question: null }] }

    it("offers Hết lượt on a stale canResolve once the countdown hits zero", () => {
        renderRound(
            "ve-dich",
            { verdictOf: () => "CORRECT", remaining: 0 },
            { ...spent, capabilities: { canResolve: false } },
            duel(),
        )

        expect(screen.getByRole("button", { name: "Hết lượt" })).toBeInTheDocument()
    })

    it("keeps waiting while the race clock still has time on it", () => {
        renderRound(
            "ve-dich",
            { verdictOf: () => "CORRECT", remaining: 30 },
            { ...running, capabilities: { canResolve: false } },
            duel(),
        )

        expect(screen.queryByRole("button", { name: "Hết lượt" })).toBeNull()
    })

    it("never overrides a refusal that has nothing to do with the clock", () => {
        renderRound(
            "ve-dich",
            { verdictOf: () => "CORRECT", remaining: 0 },
            { ...spent, capabilities: { canResolve: false } },
            veDichMc({ phase: 2, openStage: "current", clockStarted: true }),
        )

        expect(screen.queryByRole("button", { name: "Hết lượt" })).toBeNull()
    })
})
