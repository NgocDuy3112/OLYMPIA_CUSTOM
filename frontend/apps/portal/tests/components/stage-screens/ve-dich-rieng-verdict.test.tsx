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

// The rail card of a seat. The strip now names the same seats, so a bare text query
// would match twice: the card is the button.
const cardOf = (name: string) => screen.getByRole("button", { name: new RegExp(name) })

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
        clearVerdict: judging.clearVerdict,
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
        await user.click(cardOf("Bình"))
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
        await user.click(cardOf("Bình"))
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

        await user.click(cardOf("Bình"))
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

describe("VeDichRieng — a turn that scores two seats grades both, one tick each", () => {
    it("Đúng grades the answerer, and a repeat press pays nobody", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // The engine scores the answerer AND the buzzer. A press with nothing ticked
        // grades the first seat still owed a verdict, and only that one: a stray
        // double press must not pay the buzzer.
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("none")

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("none")

        // The second seat takes a tick, which the strip names.
        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("CORRECT")
    })

    it("a press moves the held verdict and leaves no badge on the card", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // The card badge is gone by request: the verdict lives in the console's state
        // and rides the resolve, and the flash plays when the score moves.
        expect(screen.queryByText("ĐÚNG")).toBeNull()

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(screen.queryByText("ĐÚNG")).toBeNull()

        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Sai" }))
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("INCORRECT")
        expect(screen.queryByText("SAI")).toBeNull()
    })

    it("Bỏ chấm takes the held verdict back", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // Nothing stops the operator from taking a press back before the resolve.
        expect(screen.queryByRole("button", { name: "Bỏ chấm" })).toBeNull()

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")

        await user.click(screen.getByRole("button", { name: "Bỏ chấm" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        expect(screen.queryByRole("button", { name: "Bỏ chấm" })).toBeNull()
    })

    it("the strip names the seats of the turn and the verdict held for each", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // No mark on the card, so the strip is the only place the press can be read.
        const tally = screen.getByText("còn 2 chỗ").parentElement
        expect(tally).toHaveTextContent("An")
        expect(tally).toHaveTextContent("Bình")

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByText("còn 1 chỗ").parentElement).toHaveTextContent("An ✓")

        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Sai" }))
        expect(screen.getByText("sẵn sàng chốt").parentElement).toHaveTextContent("Bình ✗")
    })

    it("the answerer never holds Hết lượt, even when ungraded", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // The one gate is the buzzer; with the buzzer graded, Hết lượt is live even
        // though the answerer is not.
        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        expect(screen.getByRole("button", { name: "Hết lượt" })).toBeInTheDocument()
    })

    it("a duel nobody has buzzed swallows the press", async () => {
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

        // The engine pays an unbuzzed duel by rule: no seat is gradeable yet, so a
        // press changes nothing.
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.queryByText("ĐÚNG")).toBeNull()
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("none")
    })

    it("between questions a verdict press changes nothing", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={{ open: [], table: TWO_PLAYERS }}
                mc={veDichMc({ phase: 2, picksConfirmed: true, buzzerId: null })}
            />,
        )

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.queryByText("ĐÚNG")).toBeNull()
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("none")
    })
})

describe("VeDichRieng — the round prints no hint line", () => {
    // The hint is gone by request: no state of the turn prints a line under the card.
    const HINT = /Chưa mở câu hỏi để chấm|Lượt này chưa có ai để chấm|Chưa chấm:|Đã chấm:/

    it("prints nothing between questions, and nothing while seats are graded", async () => {
        const user = userEvent.setup()
        const first = render(
            <RiengHarness
                projection={{ open: [], table: TWO_PLAYERS }}
                mc={veDichMc({ phase: 2, picksConfirmed: true, buzzerId: null })}
            />,
        )
        expect(screen.queryByText(HINT)).toBeNull()
        first.unmount()

        const second = render(<RiengHarness projection={opened} mc={buzzed()} />)
        expect(screen.queryByText(HINT)).toBeNull()

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.queryByText(HINT)).toBeNull()

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.queryByText(HINT)).toBeNull()
        second.unmount()
    })
})
