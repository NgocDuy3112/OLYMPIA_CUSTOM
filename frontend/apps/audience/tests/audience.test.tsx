import { act, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AudienceScreen } from "@shared/deck/audience"
import { audienceSignalsOf } from "@shared/deck/audience-flash"
import { audienceCtx, audienceView, type AudienceRemaining } from "@shared/deck/audience-view"
import type { PlayerView } from "@shared/deck/types"

function view(over: Partial<PlayerView> = {}): PlayerView {
    return {
        matchId: "m1",
        roundId: "ve-dich",
        version: 1,
        stage: "phase2",
        open: [],
        table: [],
        me: { pickedTiles: [], hintVerdicts: {} },
        hintAnswers: {},
        keywordDeadlineAt: null,
        keywordLength: 0,
        keywordKind: "letters",
        ...over,
    }
}

const question = {
    questionId: "q1",
    kind: "TEXT" as const,
    position: 1,
    questionText: "Câu hỏi",
    media: null,
    payload: {},
}

const remaining = (over: Partial<AudienceRemaining> = {}): AudienceRemaining => ({
    remaining: 0,
    oralRemaining: 0,
    ...over,
})

afterEach(() => {
    vi.useRealTimers()
})

describe("the LED never paints an answer box", () => {
    const deadlineAt = new Date(Date.now() + 15_000).toISOString()
    const openView = (roundId: string, stage: string, over: Partial<PlayerView> = {}) =>
        view({ roundId, stage, open: [{ questionId: "q1", deadlineAt, question }], ...over })

    const cases: Array<[string, PlayerView]> = [
        ["ve-dich chung", openView("ve-dich", "phase1")],
        ["khởi động chung", openView("khoi-dong", "chung")],
        ["khởi động riêng", openView("khoi-dong", "phase1")],
        ["giải mã gợi ý", openView("giai-ma", "hint")],
        [
            "giải mã từ khoá",
            openView("giai-ma", "keyword", {
                keyword: { questionId: "k1", question: { ...question, kind: "KEYWORD" } },
                keywordDeadlineAt: deadlineAt,
            }),
        ],
        ["bứt phá", openView("but-pha", "open")],
    ]

    for (const [name, v] of cases) {
        it(`${name}: the question paints, no input, no button`, () => {
            render(<AudienceScreen view={v} />)

            expect(screen.queryByRole("textbox")).toBeNull()
            expect(screen.queryByRole("button")).toBeNull()
        })
    }
})

const tiebreak = {
    matchId: "m1",
    version: 4,
    stage: "tiebreak",
    questionId: "t1",
    cursor: 0,
    ended: false,
    window: {
        mode: "Buzz" as const,
        eligibility: "Everyone" as const,
        buzzer: "u2",
        buzzerMs: 1234,
        locked: false,
    },
    windowOpen: true,
    deadlineAt: new Date(Date.now() + 20_000).toISOString(),
    players: [
        { id: "u1", displayName: "An", points: 220, rank: 1, eliminated: false },
        { id: "u2", displayName: "Bình", points: 220, rank: 2, eliminated: false },
    ],
    me: null,
    question: { ...question, questionText: "Ai là người đầu tiên?" },
}

describe("the wall takes the room's colour from the stage, like the desk", () => {
    it("sets data-glow to the round the desk is in", () => {
        render(<AudienceScreen view={view({ roundId: "giai-ma", stage: "hint" })} />)

        expect(document.documentElement.dataset.glow).toBe("giai-ma")
    })

    it("falls back to the lobby colour while a round is waiting", () => {
        render(<AudienceScreen view={view({ roundId: "ve-dich", stage: "ended" })} />)

        expect(document.documentElement.dataset.glow).toBe("lobby")
    })
})

describe("the wall paints the câu hỏi phụ instead of staying on the round", () => {
    it("shows the tie-break question, the seats and the buzzer", () => {
        render(<AudienceScreen view={view({ roundId: "ve-dich", stage: "ended", tiebreak })} />)

        expect(screen.getByText("Câu hỏi phụ")).toBeInTheDocument()
        expect(screen.getByText("Ai là người đầu tiên?")).toBeInTheDocument()
        expect(screen.getByText("An")).toBeInTheDocument()
        expect(screen.getByText("Bình")).toBeInTheDocument()
        expect(screen.queryByRole("button")).toBeNull()
    })
})

describe("the wall marks a locked keyword on the seat", () => {
    it("shows Đã nộp, but never the submitted word", () => {
        render(
            <AudienceScreen
                view={view({
                    roundId: "giai-ma",
                    stage: "keyword",
                    table: [{ id: "u1", displayName: "An", points: 0, rank: 1 }],
                    facts: { players: [{ id: "u1", keywordLocked: true, eliminated: false }] },
                })}
            />
        )

        expect(screen.getByText("Đã nộp")).toBeInTheDocument()
        expect(screen.getByText("An")).toBeInTheDocument()
    })
})

describe("the wall flashes what the desk flashes", () => {
    it("a judged keyword raises the same correct/wrong signal the desk shows", () => {
        const signals = audienceSignalsOf(view({
            roundId: "giai-ma",
            keyword: { questionId: "k1", question: { ...question, kind: "KEYWORD" } },
            facts: { players: [{ id: "u1", keywordLocked: true, eliminated: false }] },
            publicVerdicts: [{ questionId: "k1", userId: "u1", verdict: "CORRECT" }],
        }))

        expect(signals.map((signal) => signal.kind)).toEqual(["keyword-submitted", "keyword-correct"])
        expect(signals[1].seatId).toBe("u1")
    })

    it("a phase-2 buzz raises the buzz signal the desk shows", () => {
        const signals = audienceSignalsOf(view({
            roundId: "ve-dich",
            stage: "phase2",
            facts: { phase: 2, turnPlayerId: "u1", buzzerId: "u2", powersLeft: ["STAR"] },
        }))

        expect(signals.map((signal) => signal.kind)).toEqual(["buzz"])
        expect(signals[0].seatId).toBe("u2")
    })
})

describe("the LED reads the stage from the desk's facts", () => {
    const tilesOf = (container: HTMLElement): HTMLElement[] => {
        const grid = [...container.querySelectorAll("div")]
            .find((el) => el.style.gridTemplateColumns.includes("repeat(2"))
        return grid ? ([...grid.children] as HTMLElement[]) : []
    }

    it("giải mã opens and greys the hint tiles the operator opened and picked", () => {
        const { container } = render(
            <AudienceScreen
                view={view({
                    roundId: "giai-ma",
                    stage: "hint",
                    facts: {
                        hintIds: ["h1", "h2", "h3", "h4"],
                        openHintId: "h2",
                        hintsPicked: ["h1"],
                    },
                })}
            />
        )

        const tiles = tilesOf(container)
        expect(tiles).toHaveLength(4)
        expect(tiles[1].className).toContain("bg-primary")
        expect(tiles[0].className).toContain("bg-muted")
        expect(tiles[2].className).toContain("bg-card")
    })

    it("bứt phá greys the tiles the desk already used", () => {
        const { container } = render(
            <AudienceScreen
                view={view({
                    roundId: "but-pha",
                    stage: "open",
                    facts: { questionId: "q1", opened: true, clockStarted: true },
                })}
            />
        )

        expect(tilesOf(container)).toHaveLength(0)
    })
})

describe("audienceCtx — the LED takes its countdown from the caller", () => {
    it("carries the remaining time instead of a frozen zero", () => {
        const ctx = audienceCtx(view(), remaining({ remaining: 4_500, oralRemaining: 12_000 }))
        expect(ctx.audience).toBe(true)
        expect(ctx.remaining).toBe(4_500)
        expect(ctx.oralRemaining).toBe(12_000)
        expect(ctx.clock.skew()).toBe(0)
    })

    it("is a spectator: no player identity and no commands", () => {
        const ctx = audienceCtx(view(), remaining())
        expect(ctx.myId).toBeNull()
        expect(() => ctx.command({ type: "buzz", questionId: "q1" })).not.toThrow()
    })
})

describe("the LED clock counts down", () => {
    it("ve-dich-rieng shows the open question's remaining time, not 00", () => {
        vi.useFakeTimers()
        const deadlineAt = new Date(Date.now() + 90_000).toISOString()
        render(
            <AudienceScreen
                view={view({ open: [{ questionId: "q1", deadlineAt, question }] })}
            />
        )
        expect(screen.getByText("90")).toBeInTheDocument()

        act(() => {
            vi.advanceTimersByTime(2_000)
        })
        expect(screen.getByText("88")).toBeInTheDocument()
    })

    it("the 5s buzz window counts down too instead of sticking at 00", () => {
        vi.useFakeTimers()
        const deadlineAt = new Date(Date.now() + 5_000).toISOString()
        render(
            <AudienceScreen
                view={view({ open: [{ questionId: "q1", deadlineAt, question }] })}
            />
        )
        expect(screen.getByText("05")).toBeInTheDocument()

        act(() => {
            vi.advanceTimersByTime(1_000)
        })
        expect(screen.getByText("04")).toBeInTheDocument()
    })

    it("khoi-dong-rieng counts the oral turn down", () => {
        vi.useFakeTimers()
        const deadlineAt = new Date(Date.now() + 30_000).toISOString()
        render(
            <AudienceScreen
                view={view({
                    roundId: "khoi-dong",
                    stage: "phase1",
                    oral: {
                        questionId: "q1",
                        question,
                        playerId: "u1",
                        index: 0,
                        total: 6,
                        elapsedS: 0,
                        budgetS: 30,
                        deadlineAt,
                    },
                })}
            />
        )
        expect(screen.getByText("30")).toBeInTheDocument()

        act(() => {
            vi.advanceTimersByTime(1_000)
        })
        expect(screen.getByText("29")).toBeInTheDocument()
    })

    it("a passed deadline reads 00 — the countdown is not stuck there by default", () => {
        vi.useFakeTimers()
        const deadlineAt = new Date(Date.now() - 1_000).toISOString()
        render(
            <AudienceScreen
                view={view({ open: [{ questionId: "q1", deadlineAt, question }] })}
            />
        )
        expect(screen.getByText("00")).toBeInTheDocument()
    })
})

describe("the LED tells the three pick-board states apart", () => {
    const pickView = (board: NonNullable<PlayerView["board"]>) =>
        view({ roundId: "ve-dich", stage: "phase1", open: [], board })

    it("paints a picked cell the way the desk paints it, apart from free and used cells", () => {
        render(
            <AudienceScreen
                view={pickView([
                    { questionId: "q20a", value: 20, where: "pending" },
                    { questionId: "q20b", value: 20, where: "free" },
                    { questionId: "q20c", value: 20, where: "taken" },
                    { questionId: "q30a", value: 30, where: "free" },
                    { questionId: "q30b", value: 30, where: "free" },
                    { questionId: "q30c", value: 30, where: "free" },
                ])}
            />
        )

        const picked = screen.getByTitle("Ô câu 20 điểm — đã chọn")
        expect(picked.className).toContain("bg-primary")
        expect(picked.className).toContain("ring-(--warning)")

        const free = screen.getAllByTitle("Câu 20 điểm còn trống")[0]
        expect(free.className).toContain("bg-background/50")
        expect(free.className).not.toContain("bg-primary")

        const used = screen.getByTitle("Câu 20 điểm đã dùng")
        expect(used.className).toContain("opacity-50")
        expect(used.className).not.toContain("bg-primary")
    })

    it("chips name the staged question even though the LED has no me.pendingPicks", () => {
        render(
            <AudienceScreen
                view={pickView([
                    { questionId: "q20a", value: 20, where: "pending" },
                    { questionId: "q30a", value: 30, where: "free" },
                    { questionId: "q30b", value: 30, where: "free" },
                    { questionId: "q30c", value: 30, where: "free" },
                    { questionId: "q30d", value: 30, where: "free" },
                    { questionId: "q30e", value: 30, where: "free" },
                ])}
            />
        )

        const chips = screen.getAllByTitle("Đã chọn câu 20 điểm")
        expect(chips).toHaveLength(1)
        expect(chips[0].className).not.toContain("stage-pulse")
    })
})

describe("the LED takes the player view out of whatever carries it", () => {
    it("unwraps the console envelope an older feed put around the view", () => {
        const flat = view({ roundId: "but-pha", open: [] })
        const wrapped = { projection: { ...flat, me: undefined }, roundEnded: true }

        const led = audienceView(wrapped as never)

        expect(led.roundId).toBe("but-pha")
        expect(led.open).toEqual([])
        expect(led.open).toEqual([])
        expect(led.me).toEqual({ pickedTiles: [], hintVerdicts: {} })
    })

    it("paints a flat view as it arrives", () => {
        expect(audienceView({ ...view(), roundEnded: false }).roundId).toBe("ve-dich")
    })

    it("says what arrived when neither shape is a player view", () => {
        expect(() => audienceView({ version: 3 } as never))
            .toThrow(/không phải player view/)
    })

    it("names the empty read instead of dereferencing it", () => {
        expect(() => audienceView(null)).toThrow(/không nhận được dữ liệu/)
        expect(() => audienceView(undefined)).toThrow(/không nhận được dữ liệu/)
    })
})
