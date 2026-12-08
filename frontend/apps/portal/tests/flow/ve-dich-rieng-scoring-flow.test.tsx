import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import type { ConsoleFacts } from "@/components/stage/deck"
import { veDichVerdictSeatsOf } from "@/console/lib/judging"
import { railCardsOf } from "@/console/lib/rail-cards"
import { useConsoleJudging } from "@/console/model/use-console-judging"
import { useConsolePlans } from "@/console/model/use-console-plans"
import type { ConsoleTransport } from "@/console/model/use-console-transport"
import type { LiveAction } from "@/lib/live-actions"
import type { Projection, QuestionAnswerRow, VeDichConsole } from "@/lib/live"
import { roundModuleOf } from "@/rounds"
import { facts, openQ, veDichMc, type ProjectionOverride } from "../helpers/stage-facts"


const OPEN_ID = "q1"
const VALUE = 20

const SEATS = [
    { id: "u1", displayName: "An", points: 0, rank: 1 },
    { id: "u2", displayName: "Bình", points: 0, rank: 2 },
]

const cardOf = (name: string) => screen.getByRole("button", { name: new RegExp(name) })

const row = (
    userId: string,
    verdict: "CORRECT" | "INCORRECT",
    pointsAwarded: number,
): QuestionAnswerRow => ({
    questionId: OPEN_ID,
    userId,
    value: null,
    verdict,
    pointsAwarded,
})

const tableOf = (rows: QuestionAnswerRow[], adjust: Record<string, number> = {}) =>
    SEATS.map((seat) => ({
        ...seat,
        points: rows
            .filter((entry) => entry.userId === seat.id)
            .reduce((sum, entry) => sum + (entry.pointsAwarded ?? 0), 0) + (adjust[seat.id] ?? 0),
    }))

const opened: ProjectionOverride = { open: [openQ], table: SEATS }

const turn = (over: Partial<VeDichConsole> = {}): VeDichConsole =>
    veDichMc({
        phase: 2,
        turnPlayerId: "u1",
        answererId: "u1",
        openStage: "buzz",
        clockStarted: true,
        ...over,
    })

function Console({
    mc,
    projection,
    rows,
    table,
    sent,
}: {
    mc: VeDichConsole
    projection: ProjectionOverride
    rows: QuestionAnswerRow[]
    table: Projection["table"]
    sent: LiveAction[]
}) {
    const openIds = (projection.open ?? []).map((entry) => entry.questionId)
    const send = (action: LiveAction) => {
        sent.push(action)
    }
    const judging = useConsoleJudging({
        roundId: "ve-dich",
        questions: [],
        openIds,
        answerRows: rows,
        send,
        verdictSeats: veDichVerdictSeatsOf(mc),
    })
    const baseCards = railCardsOf({
        table,
        rows: judging.rows,
        answerRows: rows,
        roundId: "ve-dich",
        railVariant: "compact",
        railQ: judging.judgingId ?? judging.resolvingId,
        railQuestion: null,
        judgingId: judging.judgingId,
        resolvingId: judging.resolvingId,
        target: judging.target,
        selectedIds: judging.selectedIds,
        overrides: judging.overrides,
        videoOf: () => null,
        peerControls: new Map(),
        giaiMa: null,
        veDich: mc,
        khoiDong: null,
    })
    const base = facts({ baseCards }, projection, mc, [], "ve-dich")
    const transport = {
        roundId: "ve-dich",
        open: base.v.projection.open,
        questions: [],
        byId: () => null,
        send,
        sendChain: async () => {},
    } as unknown as ConsoleTransport
    const plans = useConsolePlans({
        transport,
        judging,
        veDich: mc,
        currentPhase: 2,
        lobby: null,
        nav: { enterRound: () => {}, backToWaiting: () => {} },
        onStartError: () => {},
    })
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
        hetLuot: plans.hetLuot,
        send,
        flash: judging.verdictRefusal ?? base.flash,
    }
    const module = roundModuleOf("ve-dich")
    if (module === null) throw new Error("no ve-dich module")
    return (
        <>
            {module.render(wired)}
            <span data-testid="verdict-u1">{judging.verdictOf(OPEN_ID, "u1") ?? "none"}</span>
            <span data-testid="verdict-u2">{judging.verdictOf(OPEN_ID, "u2") ?? "none"}</span>
            <span data-testid="held">{Object.keys(judging.overrides).join(",")}</span>
        </>
    )
}

describe("Về Đích Riêng — a seat is picked, then the verdict is pressed", () => {
    it("the picked seat takes Đúng, and the press itself is the verdict", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        render(<Console mc={turn()} projection={opened} rows={[]} table={SEATS} sent={sent} />)

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(sent).toEqual([{ kind: "ve-dich.judgeAll", verdicts: [{ playerId: "u1", correct: true }] }])
    })

    it("Sai grades the picked seat as wrong", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        render(<Console mc={turn()} projection={opened} rows={[]} table={SEATS} sent={sent} />)

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Sai" }))

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("INCORRECT")
        expect(sent).toEqual([{ kind: "ve-dich.judgeAll", verdicts: [{ playerId: "u1", correct: false }] }])
    })

    it("a press with no seat picked is refused, and no resolve follows", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        render(<Console mc={turn()} projection={opened} rows={[]} table={SEATS} sent={sent} />)

        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByRole("alert")).toHaveTextContent("Chọn thí sinh trước khi chấm")
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("none")
        expect(screen.getByTestId("held")).toHaveTextContent("")

        expect(sent).toEqual([])
    })

    it("a buzzer verdict rides the resolve only when a buzzer is recorded", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        render(
            <Console
                mc={turn({ buzzerId: "u2", buzzerMs: 900 })}
                projection={opened}
                rows={[]}
                table={SEATS}
                sent={sent}
            />,
        )

        await user.click(cardOf("Bình"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(screen.getByTestId("verdict-u2")).toHaveTextContent("CORRECT")
        expect(sent).toEqual([{ kind: "ve-dich.judgeAll", verdicts: [{ playerId: "u2", correct: true }] }])
    })
})

describe("Về Đích Riêng — the opposite press is the way back", () => {
    it("a press is paid at once, so there is no Bỏ chấm — the flip corrects it", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        render(<Console mc={turn()} projection={opened} rows={[]} table={SEATS} sent={sent} />)

        expect(screen.queryByText("Bỏ chấm")).toBeNull()

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")

        await user.click(screen.getByRole("button", { name: "Sai" }))

        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("INCORRECT")
        expect(sent).toEqual([
            { kind: "ve-dich.judgeAll", verdicts: [{ playerId: "u1", correct: true }] },
            { kind: "ve-dich.judgeAll", verdicts: [{ playerId: "u1", correct: false }] },
        ])
    })

    it("after the row lands it is the record, and the held press is dropped", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        const view = render(
            <Console mc={turn()} projection={opened} rows={[]} table={SEATS} sent={sent} />,
        )

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))
        expect(screen.getByTestId("held")).toHaveTextContent("q1:u1")

        const rows = [row("u1", "CORRECT", VALUE)]
        view.rerender(
            <Console mc={turn()} projection={opened} rows={rows} table={tableOf(rows)} sent={sent} />,
        )

        expect(screen.getByTestId("held")).toHaveTextContent("")
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
        expect(screen.queryByText("Bỏ chấm")).toBeNull()
    })
})

describe("Về Đích Riêng — the card marks the question its verdict lands on", () => {
    it("a press marks the card once — on the row the engine writes, with its points", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        const view = render(
            <Console mc={turn()} projection={opened} rows={[]} table={SEATS} sent={sent} />,
        )

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        expect(sent).toEqual([{ kind: "ve-dich.judgeAll", verdicts: [{ playerId: "u1", correct: true }] }])
        expect(within(cardOf("An")).queryByRole("status")).toBeNull()

        const rows = [row("u1", "CORRECT", VALUE)]
        view.rerender(
            <Console mc={turn()} projection={opened} rows={rows} table={tableOf(rows)} sent={sent} />,
        )

        const mark = within(cardOf("An")).getByRole("status")
        expect(mark.getAttribute("aria-label")).toBe("Đúng, +20 điểm, tổng 20")
    })

    it("a verdict that pays nothing still marks the card", async () => {
        const sent: LiveAction[] = []
        const view = render(
            <Console mc={turn()} projection={opened} rows={[]} table={SEATS} sent={sent} />,
        )

        const rows = [row("u1", "INCORRECT", 0)]
        view.rerender(
            <Console mc={turn()} projection={opened} rows={rows} table={tableOf(rows)} sent={sent} />,
        )

        const mark = within(cardOf("An")).getByRole("status")
        expect(mark.getAttribute("aria-label")).toBe("Sai, tổng 0")
        expect(mark.textContent).toBe("")
    })

    it("an adjust and a regrade move the points and stay quiet", async () => {
        const sent: LiveAction[] = []
        const graded = [row("u1", "CORRECT", VALUE)]
        const view = render(
            <Console
                mc={turn()}
                projection={opened}
                rows={graded}
                table={tableOf(graded)}
                sent={sent}
            />,
        )

        expect(within(cardOf("An")).queryByRole("status")).toBeNull()

        view.rerender(
            <Console
                mc={turn()}
                projection={opened}
                rows={graded}
                table={tableOf(graded, { u1: 15 })}
                sent={sent}
            />,
        )
        expect(within(cardOf("An")).queryByRole("status")).toBeNull()

        const regraded = [row("u1", "CORRECT", 5)]
        view.rerender(
            <Console
                mc={turn()}
                projection={opened}
                rows={regraded}
                table={tableOf(regraded)}
                sent={sent}
            />,
        )
        expect(within(cardOf("An")).queryByRole("status")).toBeNull()

        const flipped = [row("u1", "INCORRECT", 0)]
        view.rerender(
            <Console
                mc={turn()}
                projection={opened}
                rows={flipped}
                table={tableOf(flipped)}
                sent={sent}
            />,
        )
        expect(within(cardOf("An")).queryByRole("status")).toBeNull()
    })
})

describe("Về Đích Riêng — the points reach the table", () => {
    it("the resolved points show on the seat's card", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        const view = render(
            <Console mc={turn()} projection={opened} rows={[]} table={SEATS} sent={sent} />,
        )

        const scoreOf = (name: string) =>
            within(cardOf(name)).getByTitle("Sửa điểm câu trả lời").textContent
        expect(scoreOf("An")).toBe("0")

        await user.click(cardOf("An"))
        await user.click(screen.getByRole("button", { name: "Đúng" }))

        const rows = [row("u1", "CORRECT", VALUE)]
        view.rerender(
            <Console mc={turn()} projection={opened} rows={rows} table={tableOf(rows)} sent={sent} />,
        )

        expect(scoreOf("An")).toBe("20")
        expect(scoreOf("Bình")).toBe("0")
    })
})
describe("Về Đích Riêng — closing the question does not grade it again", () => {
    it("a close press sends the close alone, and the graded row stays the record", async () => {
        const user = userEvent.setup()
        const sent: LiveAction[] = []
        const rows = [row("u1", "CORRECT", VALUE)]
        const view = render(
            <Console
                mc={turn()}
                projection={{ ...opened, capabilities: { canCloseQuestion: true } }}
                rows={rows}
                table={tableOf(rows)}
                sent={sent}
            />,
        )

        await user.click(screen.getByRole("button", { name: "Đóng câu" }))

        expect(sent).toEqual([{ kind: "ve-dich.closeQuestion" }])

        view.rerender(
            <Console
                mc={turn({ openStage: null })}
                projection={{ open: [], capabilities: { canEndTurn: true } }}
                rows={rows}
                table={tableOf(rows)}
                sent={sent}
            />,
        )
        expect(sent).toEqual([{ kind: "ve-dich.closeQuestion" }])
        expect(screen.getByTestId("verdict-u1")).toHaveTextContent("CORRECT")
    })

})
