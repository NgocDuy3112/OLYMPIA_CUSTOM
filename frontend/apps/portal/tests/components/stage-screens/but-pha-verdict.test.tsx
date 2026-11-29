import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { ConsoleFacts } from "@/components/stage/deck"
import { verdictSeatsOf } from "@/console/lib/judging"
import { railCardsOf } from "@/console/lib/rail-cards"
import { useConsoleJudging } from "@/console/model/use-console-judging"
import type { LiveAction } from "@/lib/live-actions"
import { roundModuleOf } from "@/rounds"
import { TWO_PLAYERS, facts, openQ } from "../../helpers/stage-facts"

// The hook the console really runs, wired the way use-console-model wires it:
// Bứt phá gets no seat list at all, so a ticked card must reach the finalize.
function ButPhaHarness({ send }: { send: (action: LiveAction) => void }) {
    const judging = useConsoleJudging({
        roundId: "but-pha",
        questions: [],
        openIds: [openQ.questionId],
        answerRows: [],
        send,
        verdictSeats: verdictSeatsOf("but-pha", null),
    })
    const baseCards = railCardsOf({
        table: TWO_PLAYERS,
        rows: judging.rows,
        answerRows: [],
        roundId: "but-pha",
        railVariant: "answers",
        railQ: judging.judgingId,
        railQuestion: null,
        judgingId: judging.judgingId,
        resolvingId: judging.resolvingId,
        target: judging.target,
        selectedIds: judging.selectedIds,
        overrides: judging.overrides,
        videoOf: () => null,
        peerControls: new Map(),
        giaiMa: null,
        veDich: null,
        khoiDong: null,
    })
    const base = facts({ baseCards, send }, { open: [openQ] }, null, [], "but-pha")
    const wired: ConsoleFacts = {
        ...base,
        rows: judging.rows,
        judgingId: judging.judgingId,
        target: judging.target,
        selectedIds: judging.selectedIds,
        setSelectedQ: judging.setSelectedQ,
        setSelectedPlayer: judging.setSelectedPlayer,
        toggleSelect: judging.toggleSelect,
        verdictOf: judging.verdictOf,
        setVerdict: judging.setVerdict,
        clearVerdict: judging.clearVerdict,
        flash: judging.verdictRefusal ?? base.flash,
    }
    const module = roundModuleOf("but-pha")
    if (module === null) throw new Error("no but-pha module")
    return <>{module.render(wired)}</>
}

const cardOf = (name: string) => screen.getByRole("button", { name: new RegExp(name) })

describe("ButPha — a verdict press grades the card the operator ticked", () => {
    it("with nobody ticked, Đúng grades nothing and says why", async () => {
        const user = userEvent.setup()
        render(<ButPhaHarness send={vi.fn()} />)

        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByRole("alert")).toHaveTextContent("Chọn thí sinh trước khi chấm")
    })

    it("a ticked card reaches but-pha.finalize with no refusal", async () => {
        const user = userEvent.setup()
        const send = vi.fn()
        render(<ButPhaHarness send={send} />)

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.queryByRole("alert")).toBeNull()
        // The held press plays its mark right away — a grade is never silent.
        expect(screen.getByRole("status", { name: /Đúng/ })).toBeTruthy()
        expect(send).toHaveBeenCalledWith({
            kind: "but-pha.finalize",
            questionId: openQ.questionId,
            verdicts: [{ playerId: "u1", correct: true }],
        })
    })

    it("the ticked seat takes Sai the same way", async () => {
        const user = userEvent.setup()
        const send = vi.fn()
        render(<ButPhaHarness send={send} />)

        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Sai" }))

        expect(screen.queryByRole("alert")).toBeNull()
        expect(send).toHaveBeenCalledWith({
            kind: "but-pha.finalize",
            questionId: openQ.questionId,
            verdicts: [{ playerId: "u2", correct: false }],
        })
    })
})
