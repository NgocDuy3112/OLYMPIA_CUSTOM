import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useActionFlash, ACTION_FLASH_MS, type ActionSignal } from "@shared/deck/action-flash"
import { ActionFlashLayer } from "@shared/deck/action-flash-view"
import { ActionFlashContext } from "@shared/deck/action-flash"
import { PlayerCard } from "@shared/deck/rail-card-view"
import { actionSignalsOf } from "@/console/lib/action-signals"
import type { LiveResponse } from "@/lib/live"
import { roundModuleOf } from "@/rounds"
import { facts, veDichMc } from "../helpers/stage-facts"

const railCard = (over: { id: string; name: string }) => ({
    ...over,
    points: 0,
    state: "waiting" as const,
})

function Probe({ signals }: { signals: ActionSignal[] }) {
    const flash = useActionFlash(signals)
    return <ActionFlashLayer flash={flash} />
}

describe("action flash — the stage says which action just landed", () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it("says nothing while no action has landed", () => {
        render(<Probe signals={[]} />)
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("records what the screen opens with and replays none of it", () => {
        render(<Probe signals={[{ kind: "keyword-wrong", key: "u1:INCORRECT" }]} />)
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("plays the newest cue when a new signal lands", () => {
        const { rerender } = render(<Probe signals={[]} />)
        rerender(<Probe signals={[{ kind: "power-star", key: "u1", detail: "An" }]} />)

        const status = screen.getByRole("status")
        expect(status.querySelector(".lucide-star")).not.toBeNull()
        expect(status.textContent).toContain("Ngôi sao hy vọng")
        expect(status.textContent).toContain("An")
        expect(status.getAttribute("aria-label")).toBe("Ngôi sao hy vọng — An")
    })

    it("plays one cue when a chain lands two actions at once", () => {
        const { rerender } = render(<Probe signals={[]} />)
        rerender(<Probe signals={[
            { kind: "power-assign", key: "u1", detail: "An" },
            { kind: "lock-hints", key: "h1" },
        ]} />)

        const status = screen.getByRole("status")
        expect(status.textContent).toContain("Chốt gợi ý")
        expect(status.querySelector(".lucide-lock")).not.toBeNull()
    })

    it("hands the stage back after the beat", () => {
        const { rerender } = render(<Probe signals={[]} />)
        rerender(<Probe signals={[{ kind: "power-assign", key: "u1", detail: "An" }]} />)
        expect(screen.getByRole("status")).toBeTruthy()

        act(() => {
            vi.advanceTimersByTime(ACTION_FLASH_MS + 100)
        })
        expect(screen.queryByRole("status")).toBeNull()
    })

    it("replays the same action when it lands again", () => {
        const { rerender } = render(<Probe signals={[]} />)
        rerender(<Probe signals={[{ kind: "keyword-correct", key: "u1:CORRECT", detail: "An" }]} />)
        act(() => {
            vi.advanceTimersByTime(ACTION_FLASH_MS + 100)
        })
        expect(screen.queryByRole("status")).toBeNull()

        rerender(<Probe signals={[{ kind: "keyword-correct", key: "u2:CORRECT", detail: "Bình" }]} />)
        expect(screen.getByRole("status").textContent).toContain("Từ khoá đúng")
    })

    it("falls back to the plain label when the action names no seat", () => {
        const { rerender } = render(<Probe signals={[]} />)
        rerender(<Probe signals={[{ kind: "lock-hints", key: "h1" }]} />)
        expect(screen.getByRole("status").getAttribute("aria-label")).toBe("Chốt gợi ý")
    })
})

function view(over: Omit<Partial<LiveResponse>, "projection"> & {
    projection?: Partial<LiveResponse["projection"]>
    roundId?: string
}): LiveResponse {
    return {
        version: 1,
        roundId: over.roundId ?? "ve-dich",
        state: {},
        questions: over.questions ?? [],
        projection: {
            matchId: "m1",
            roundId: over.roundId ?? "ve-dich",
            version: 1,
            stage: "phase2",
            open: [],
            table: [
                { id: "u1", displayName: "An", points: 10, rank: 1 },
                { id: "u2", displayName: "Bình", points: 0, rank: 2 },
            ],
            hintAnswers: {},
            ...(over.projection ?? {}),
        },
        roundEnded: false,
        connected: [],
        console: over.console ?? null,
        controller: null,
    } as unknown as LiveResponse
}

function veDichConsole(over: Record<string, unknown>) {
    return {
        roundId: "ve-dich",
        console: {
            phase: 2,
            turnPlayerId: "u1",
            openStage: "current",
            answererId: "u1",
            buzzerId: null,
            buzzerMs: null,
            power: null,
            assignedToId: null,
            pendingQuestionId: null,
            stagedPower: null,
            turnPowerUsed: false,
            powersLeft: ["STAR", "ASSIGN"],
            ...over,
        },
    } as unknown as LiveResponse["console"]
}

const kinds = (signals: ActionSignal[]) => signals.map((s) => s.kind)

describe("action signals — read off the view, never off a timer", () => {
    it("names the star the moment it is spent, once", () => {
        const before = actionSignalsOf(view({ console: veDichConsole({}) }))
        expect(kinds(before)).not.toContain("power-star")

        const after = actionSignalsOf(view({ console: veDichConsole({ powersLeft: ["ASSIGN"] }) }))
        const star = after.filter((s) => s.kind === "power-star")
        expect(star).toHaveLength(1)
        expect(star[0].key).toBe("u1")
        expect(star[0].detail).toBe("An")
    })

    it("names the assign power when it is declared", () => {
        const signals = actionSignalsOf(view({ console: veDichConsole({ powersLeft: ["STAR"] }) }))
        expect(signals.filter((s) => s.kind === "power-assign")).toHaveLength(1)
    })

    it("says nothing about powers in phase 1", () => {
        const signals = actionSignalsOf(view({ console: veDichConsole({ phase: 1, powersLeft: [] }) }))
        expect(kinds(signals)).not.toContain("power-star")
        expect(kinds(signals)).not.toContain("power-assign")
    })

    it("keys each keyword verdict to its seat and its reading", () => {
        const keyword = {
            _id: "kw", roundId: "giai-ma", turnId: "keyword", position: 0,
            kind: "KEYWORD" as const, questionText: "Từ khoá", timeLimit: null, points: 100,
            payload: { acceptedAnswers: [] },
        }
        const signals = actionSignalsOf(view({
            roundId: "giai-ma",
            questions: [keyword],
            console: {
                roundId: "giai-ma",
                console: {
                    hintsRemaining: [], hintsPicked: [], openHintId: null, windowOpen: false,
                    keywordWindowOpen: true, players: [],
                },
            } as unknown as LiveResponse["console"],
            projection: {
                answers: [
                    { questionId: "kw", userId: "u1", value: { text: "abc" }, verdict: "CORRECT", pointsAwarded: 100 },
                    { questionId: "kw", userId: "u2", value: { text: "abd" }, verdict: "INCORRECT", pointsAwarded: 0 },
                ],
            },
        }))
        const correct = signals.filter((s) => s.kind === "keyword-correct")
        const wrong = signals.filter((s) => s.kind === "keyword-wrong")
        expect(correct[0].key).toBe("u1:CORRECT")
        expect(correct[0].detail).toBe("An")
        expect(wrong[0].detail).toBe("Bình")
    })

    it("pushes no signal for a round it does not know", () => {
        expect(actionSignalsOf(view({ roundId: "unknown" }))).toEqual([])
    })
})

describe("action flash — on the real round screen", () => {
    const open = { open: [{ questionId: "q1", deadlineAt: null, question: null }] }

    it("plays the star cue on the seat's own card, never in the middle of the stage", () => {
        const mod = roundModuleOf("ve-dich")
        if (!mod) throw new Error("no round module")
        const cards = [
            { id: "u1", name: "An", points: 10 },
            { id: "u2", name: "Bình", points: 0 },
        ]
        const before = facts({ baseCards: cards }, open, veDichMc({ phase: 2, revealed: true }), [], "ve-dich")
        const after = facts(
            { baseCards: cards },
            open,
            veDichMc({ phase: 2, revealed: true, powersLeft: ["ASSIGN"] }),
            [],
            "ve-dich",
        )
        const { rerender } = render(mod.render(before))
        expect(document.querySelector("[data-action-cue]")).toBeNull()

        rerender(mod.render(after))

        // The middle of the stage stays clear: the cue belongs to a seat.
        expect(document.querySelector(".action-flash")).toBeNull()
        const cue = document.querySelector("[data-action-cue]")!
        expect(cue.getAttribute("aria-label")).toBe("Ngôi sao hy vọng — An")
        // And it sits inside An's card, not the other seat's.
        const card = cue.closest("[data-rail-card]")!
        expect(card.textContent).toContain("An")
    })

    it("puts the cue on the named seat's card only", () => {
        const flash = { kind: "power-assign" as const, detail: "Bình", seatId: "u2", seq: 1 }
        render(
            <ActionFlashContext.Provider value={flash}>
                <PlayerCard card={railCard({ id: "u1", name: "An" })} />
                <PlayerCard card={railCard({ id: "u2", name: "Bình" })} />
            </ActionFlashContext.Provider>,
        )

        // One card wears the cue; the other stays bare.
        expect(screen.getAllByRole("status")).toHaveLength(1)
        const cue = screen.getByRole("status")
        expect(cue.getAttribute("aria-label")).toBe("Chỉ định đối kháng — Bình")
        const binh = screen.getByText("Bình").closest("div")!.parentElement!.parentElement!
        expect(binh.contains(cue)).toBe(true)
    })

    it("stays quiet on a round whose view holds no action", () => {
        const mod = roundModuleOf("but-pha")
        if (!mod) throw new Error("no round module")
        render(mod.render(facts({}, {}, null, [], "but-pha")))
        expect(document.querySelector(".action-flash")).toBeNull()
    })
})
