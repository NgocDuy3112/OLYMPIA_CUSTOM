import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import type { ConsoleFacts } from "@/components/stage/deck"
import { veDichVerdictSeatsOf } from "@/console/lib/judging"
import { railCardsOf } from "@/console/lib/rail-cards"
import { useConsoleJudging } from "@/console/model/use-console-judging"
import type { VeDichConsole } from "@/lib/live"
import { roundModuleOf } from "@/rounds"
import { TWO_PLAYERS, facts, openQ, veDichMc, type ProjectionOverride } from "../../helpers/stage-facts"

const OPEN_ID = "q1"

// The hook the console really runs, not a stub: pressing Đúng/Sai has to move the
// same state the resolve reads back, and the rail has to be built the way the
// console builds it — off the same verdictOf — or the harness would test a
// wiring nobody runs and could not see the trace a press leaves.
function RiengHarness({
    projection,
    mc,
    over = {},
    railVariant = "compact",
}: {
    projection: ProjectionOverride
    mc: VeDichConsole
    over?: Partial<ConsoleFacts>
    railVariant?: "compact" | "answers"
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
        verdictSeats: veDichVerdictSeatsOf(mc),
    })
    const baseCards = railCardsOf({
        table: projection.table ?? [],
        rows: judging.rows,
        roundId: "ve-dich",
        railVariant,
        railQ: judging.judgingId ?? judging.resolvingId,
        railQuestion: null,
        judgingId: judging.judgingId,
        resolvingId: judging.resolvingId,
        target: judging.target,
        selectedIds: judging.selectedIds,
        videoOf: () => null,
        peerControls: new Map(),
        giaiMa: null,
        veDich: mc,
        khoiDong: null,
        verdictOf: judging.verdictOf,
    })
    const base = facts({ baseCards, ...over }, projection, mc, [], "ve-dich")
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

const buzzed = () => veDichMc({
    phase: 2,
    turnPlayerId: "u1",
    answererId: "u1",
    openStage: "buzz",
    clockStarted: true,
    buzzerId: "u2",
    buzzerMs: 900,
})

describe("VeDichRieng — a turn that scores two seats grades both, one press each", () => {
    it("Đúng twice grades the answerer first, then the buzzer", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // The engine scores the answerer AND the buzzer. Pressing with nothing ticked
        // used to grade the buzzer every time, so the answerer could only ever be
        // resolved as wrong — and both presses looked identical on screen.
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("none")

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("CORRECT")
    })

    it("the pressed verdict shows on the seat's card", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // The verdict only travels with the resolve, so the rail is the one place a
        // press can be seen. Without it the button reads as dead.
        expect(screen.queryByText("ĐÚNG")).toBeNull()

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByText("ĐÚNG")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Sai" }))
        expect(screen.getByText("SAI")).toBeInTheDocument()
        expect(screen.getAllByText("ĐÚNG")).toHaveLength(1)
    })

    it("the strip names the seats still owed a verdict", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // A statement of fact, not a precondition: the answerer's verdict never holds
        // Hết lượt — an ungraded seat simply resolves as "không trả lời".
        expect(screen.getByText("Chưa chấm: An, Bình")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByText("Chưa chấm: Bình")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByText("Đã chấm: An, Bình")).toBeInTheDocument()
    })

    it("the hint never claims to block the resolve", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // The one gate is the buzzer; with the buzzer graded, Hết lượt is live even
        // though the answerer is not — and the strip may not suggest otherwise.
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByRole("button", { name: "Hết lượt" })).toBeInTheDocument()
        expect(screen.queryByText(/Còn phải chấm/)).toBeNull()
    })

    it("a duel nobody has buzzed says so instead of swallowing the press", async () => {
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
                })}
            />,
        )

        // The engine pays an unbuzzed duel by rule: no seat is gradeable yet, so the
        // console has to say why rather than accept a press that changes nothing.
        expect(screen.getByText("Lượt này chưa có ai để chấm")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.queryByText("ĐÚNG")).toBeNull()
        expect(screen.getByText("Lượt này chưa có ai để chấm")).toBeInTheDocument()
    })

    it("between questions the strip asks for a question instead of a verdict", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={{ open: [], table: TWO_PLAYERS }}
                mc={veDichMc({ phase: 2, picksConfirmed: true, buzzerId: null })}
            />,
        )

        expect(screen.getByText("Chưa mở câu hỏi để chấm")).toBeInTheDocument()
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.queryByText("ĐÚNG")).toBeNull()
    })
})
