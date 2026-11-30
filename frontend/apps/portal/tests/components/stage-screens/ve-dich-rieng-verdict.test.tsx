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
        answerRows: [],
        roundId: "ve-dich",
        railVariant,
        railQ: judging.judgingId ?? judging.resolvingId,
        railQuestion: null,
        judgingId: judging.judgingId,
        resolvingId: judging.resolvingId,
        target: judging.target,
        selectedIds: judging.selectedIds,
        overrides: judging.overrides,
        selectedPlayerId: projection.selectedPlayerId ?? null,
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
        // The console merges the local refusal over the server flash; the harness has
        // to do the same or it would test a wiring nobody runs.
        flash: judging.verdictRefusal ?? base.flash,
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

describe("VeDichRieng — a verdict press grades the seat the operator picked", () => {
    it("with no seat picked, Đúng grades nothing and says why", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={opened}
                mc={veDichMc({ phase: 2, turnPlayerId: "u1", answererId: "u1", openStage: "buzz", clockStarted: true })}
            />,
        )

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")

        await user.click(screen.getByRole("button", { name: "Đúng" }))

        // The console never picks the seat for the operator.
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        expect(screen.getByRole("alert")).toHaveTextContent("Chọn thí sinh trước khi chấm")
    })

    it("a picked seat takes the verdict, and the reason clears", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={opened}
                mc={veDichMc({ phase: 2, turnPlayerId: "u1", answererId: "u1", openStage: "buzz", clockStarted: true })}
            />,
        )

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByRole("alert")).toBeInTheDocument()

        await user.click(cardOf("An"))
        expect(screen.queryByRole("alert")).toBeNull()

        await user.click(screen.getByRole("button", { name: "Sai" }))

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("INCORRECT")
    })

    it("the engine's answerer never reads as picked — only the console's tick does", async () => {
        const user = userEvent.setup()
        render(
            <RiengHarness
                projection={{ ...opened, selectedPlayerId: "u1" }}
                mc={veDichMc({ phase: 2, turnPlayerId: "u1", answererId: "u1", openStage: "buzz", clockStarted: true })}
            />,
        )

        // The engine names its own subject: a subtle ring, not the console's pick —
        // a lit card behind an empty tick is what refused a correct click.
        expect(document.querySelector('[aria-pressed="true"]')).toBeNull()

        await user.click(cardOf("An"))
        expect(cardOf("An")).toHaveAttribute("aria-pressed", "true")

        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(screen.queryByRole("alert")).toBeNull()
    })

    it("a seat the turn does not score takes no verdict", async () => {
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
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        // The card IS picked — the refusal has to say the seat is wrong, not ask
        // for a pick the operator just made.
        expect(screen.getByRole("alert")).toHaveTextContent("Thí sinh này không được chấm ở lượt này")
    })
})

describe("VeDichRieng — the press is the verdict, the close is its own press", () => {
    const duelWithBuzzer = () => veDichMc({
        phase: 2,
        turnPlayerId: "u1",
        answererId: "u1",
        power: "ASSIGN",
        assignedToId: "u2",
        openStage: "buzz",
        clockStarted: true,
        buzzerId: "u2",
        buzzerMs: 1200,
    })

    it("grading the buzzer is enough — the answerer is paid by rule, never by a verdict", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("CORRECT")
        // The answerer is still ungraded: the engine's own payout does not wait for it.
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
    })

    it("a duel is graded through its buzzer alone — the answerer takes no press", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={duelWithBuzzer()} />)

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        expect(screen.getByRole("alert")).toHaveTextContent("Thí sinh này không được chấm ở lượt này")
    })

    it("the turn holds Hết lượt while the question is still open — Đóng câu comes first", () => {
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // Hết lượt is the way back to the pick board, not a way out of an open question.
        expect(screen.queryByRole("button", { name: "Hết lượt" })).toBeNull()
        expect(screen.getByText("Hết lượt")).toHaveAttribute("title", "Đóng câu đang mở trước khi hết lượt")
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

describe("VeDichRieng — a turn that scores two seats grades the one the operator picked", () => {
    it("a press with nothing picked grades neither seat", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // The engine scores the answerer AND the buzzer. The console picks neither:
        // both presses name the missing seat instead of taking one.
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        await user.click(screen.getByRole("button", { name: "Sai" }))

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("none")
        expect(screen.getByRole("alert")).toHaveTextContent("Chọn thí sinh trước khi chấm")
    })

    it("one picked seat at a time, one verdict each", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("none")

        await user.click(cardOf("An"))
        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("CORRECT")
    })

    it("a press plays the verdict flash on the card, and no line on the strip", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        expect(screen.queryByRole("status", { name: /Đúng|Sai/ })).toBeNull()

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")

        // The held press lands with the mark the resolve would play: a grade is
        // never silent, and the strip still says nothing about it.
        const flash = screen.getByRole("status", { name: /Đúng/ })
        expect(flash.getAttribute("aria-label")).toContain("Đúng")
        expect(screen.queryByText(/còn \d+ chỗ|sẵn sàng chốt/)).toBeNull()

        await user.click(cardOf("An"))
        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Sai" }))
        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("INCORRECT")
        expect(screen.getByRole("status", { name: /Sai/ })).toBeTruthy()
    })

    it("a press is a verdict, not a draft: the opposite press flips it and there is no Bỏ chấm", async () => {
        const user = userEvent.setup()
        render(<RiengHarness projection={opened} mc={buzzed()} />)

        // The points land at the press, so an "undo" would be a lie — the way back
        // is the opposite verdict, which the engine books as the net correction.
        expect(screen.queryByText("Bỏ chấm")).toBeNull()

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")

        await user.click(screen.getByRole("button", { name: "Sai" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("INCORRECT")
    })

    it("a closed question shows Đóng câu live and Hết lượt one step later", () => {
        // The engine's own guard: every seat graded and the race settled.
        render(
            <RiengHarness
                projection={{ ...opened, capabilities: { canCloseQuestion: true, canEndTurn: false } }}
                mc={buzzed()}
            />,
        )

        expect(screen.getByRole("button", { name: "Đóng câu" })).toBeInTheDocument()
        expect(screen.queryByRole("button", { name: "Hết lượt" })).toBeNull()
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

    it("even a picked card says the turn scores nobody yet", async () => {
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

        // The operator picked the answerer — the refusal must not ask for a pick
        // again; it names the real reason: this turn has no gradeable seat.
        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByRole("alert")).toHaveTextContent("Lượt này chưa có ai để chấm")
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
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
