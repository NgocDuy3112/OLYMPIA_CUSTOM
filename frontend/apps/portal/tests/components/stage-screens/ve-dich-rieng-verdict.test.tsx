import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { ConsoleFacts } from "@/components/stage/deck"
import { useConsoleJudging } from "@/console/model/use-console-judging"
import type { VeDichConsole } from "@/lib/live"
import { roundModuleOf } from "@/rounds"
import { TWO_PLAYERS, facts, openQ, veDichMc, type ProjectionOverride } from "../../helpers/stage-facts"

const CARDS = [
    { id: "u1", name: "An", points: 10 },
    { id: "u2", name: "Bình", points: 0 },
]

// The hook the console really runs, not a stub: pressing Đúng/Sai has to move the
// same state the "Hết lượt" resolve reads back.
function RiengHarness({
    projection,
    mc,
    over = {},
}: {
    projection: ProjectionOverride
    mc: VeDichConsole
    over?: Partial<ConsoleFacts>
}) {
    const openIds = (projection.open ?? []).map((entry) => (entry as { questionId: string }).questionId)
    const judging = useConsoleJudging({
        roundId: "ve-dich",
        questions: [],
        openIds,
        answerRows: [],
        send: vi.fn(),
    })
    const base = facts({ baseCards: CARDS, ...over }, projection, mc, [], "ve-dich")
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
    }
    const module = roundModuleOf("ve-dich")
    if (module === null) throw new Error("no ve-dich module")
    return <>{module.render(wired)}</>
}

const opened = { open: [openQ], table: TWO_PLAYERS }

describe("VeDichRieng — grading a seat moves the resolve", () => {
    it("ticking the answerer and pressing Đúng lets the turn resolve", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={opened}
                mc={veDichMc({ phase: 2, turnPlayerId: "u1", answererId: "u1", openStage: "buzz", clockStarted: true })}
            />,
        )

        // Nothing graded yet: the turn cannot be resolved.
        expect(screen.queryByRole("button", { name: "Hết lượt" })).toBeNull()

        await user.click(screen.getByText("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByRole("button", { name: "Hết lượt" })).toBeInTheDocument()
    })

    it("a duel grades its buzzer — the answerer's verdict is not what settles it", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={opened}
                mc={veDichMc({
                    phase: 2,
                    turnPlayerId: "u1",
                    answererId: "u1",
                    power: "ASSIGN",
                    assignedToId: "u2",
                    openStage: "buzz",
                    clockStarted: true,
                    buzzerId: "u2",
                    buzzerMs: 1200,
                })}
            />,
        )

        // The duel scores exactly one seat: whoever buzzed. Grading it must be
        // enough to resolve — the engine never reads an answerer verdict here.
        await user.click(screen.getByText("Bình"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByRole("button", { name: "Hết lượt" })).toBeInTheDocument()
    })
})
