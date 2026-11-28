import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { ConsoleFacts } from "@/components/stage/deck"
import { veDichVerdictSeatsOf } from "@/console/lib/judging"
import { useConsoleJudging } from "@/console/model/use-console-judging"
import type { VeDichConsole } from "@/lib/live"
import { roundModuleOf } from "@/rounds"
import { TWO_PLAYERS, facts, openQ, veDichMc, type ProjectionOverride } from "../../helpers/stage-facts"

const CARDS = [
    { id: "u1", name: "An", points: 10 },
    { id: "u2", name: "Bình", points: 0 },
]

const OPEN_ID = "q1"

// The hook the console really runs, not a stub: pressing Đúng/Sai has to move the
// same state the resolve reads back. The probe prints the verdicts the console
// holds, because the rieng screen shows them nowhere.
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
        // The console model hands the hook the seats this turn can grade; the
        // harness has to do the same or it would test a wiring nobody runs.
        verdictSeats: veDichVerdictSeatsOf(mc).gradeable,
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
    return (
        <>
            {module.render(wired)}
            <span data-testid="verdict-u1">{judging.verdictOf(OPEN_ID, "u1") ?? "none"}</span>
            <span data-testid="verdict-u2">{judging.verdictOf(OPEN_ID, "u2") ?? "none"}</span>
        </>
    )
}

const opened = { open: [openQ], table: TWO_PLAYERS }

describe("VeDichRieng — a verdict press always lands on a seat the round scores", () => {
    it("with nothing ticked, Đúng grades the answerer instead of vanishing", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={opened}
                mc={veDichMc({ phase: 2, turnPlayerId: "u1", answererId: "u1", openStage: "buzz", clockStarted: true })}
            />,
        )

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")

        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
    })

    it("a tick on a seat with nothing to grade still grades the turn's subject", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={opened}
                mc={veDichMc({ phase: 2, turnPlayerId: "u1", answererId: "u1", openStage: "buzz", clockStarted: true })}
            />,
        )

        // No buzzer is recorded, so u2 cannot receive a verdict this turn.
        await user.click(screen.getByText("Bình"))
        await user.click(screen.getByRole("button", { name: "Sai" }))

        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("none")
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("INCORRECT")
    })
})

describe("VeDichRieng — the answerer never holds the resolve", () => {
    it("grading the buzzer is enough to resolve", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={opened}
                mc={veDichMc({
                    phase: 2,
                    turnPlayerId: "u1",
                    answererId: "u1",
                    openStage: "buzz",
                    clockStarted: true,
                    buzzerId: "u2",
                    buzzerMs: 900,
                })}
            />,
        )

        // The answerer was never graded: the engine reads a missing answerer verdict
        // as the rule's miss, so demanding one would strand the resolve.
        await user.click(screen.getByText("Bình"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByRole("button", { name: "Hết lượt" })).toBeInTheDocument()
    })

    it("a duel is settled by its buzzer — the engine never reads an answerer verdict", async () => {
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

        await user.click(screen.getByText("Bình"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByRole("button", { name: "Hết lượt" })).toBeInTheDocument()
    })

    it("an ungraded buzzer still holds the turn — its verdict rides the resolve", () => {
        render(
            <RiengHarness
                projection={opened}
                mc={veDichMc({
                    phase: 2,
                    turnPlayerId: "u1",
                    answererId: "u1",
                    openStage: "buzz",
                    clockStarted: true,
                    buzzerId: "u2",
                    buzzerMs: 900,
                })}
            />,
        )

        expect(screen.queryByRole("button", { name: "Hết lượt" })).toBeNull()
    })
})
