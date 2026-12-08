import type { ReactNode } from "react"
import { Hand } from "lucide-react"
import {
    AnswerBand,
    AudienceFace,
    PlayerStage,
    QuestionCard,
    QuestionChips,
    Rail,
    Timer,
    type PlayerCore,
    SubmissionLog,
    type SubmissionEntry,
} from "../player-deck"
import { STRIP_R, TYPE, pt } from "../geometry"
import { playerTurnChips, pendingPicksOf, RIENG_PICK_VALUES } from "../ve-dich-board"
import { VeDichPickBoard } from "../ve-dich-pick-board"
import { timerRemainingOf } from "@shared/lib/clock"
import { COPY } from "../copy"
import type { AnswerValue, VeDichCommand } from "../types"
import { SelfCueProvider } from "../self-cues"

type VeDichPlayerVariant = "rieng" | "chung"

export type VeDichRiengPlayerCtx = PlayerCore & {
    remaining: number
    answerBusy: boolean
    submitAnswer: (questionId: string, value: AnswerValue) => void
    cmdBusy: boolean
    command: (action: VeDichCommand) => void
}

export type VeDichChungPlayerCtx = PlayerCore & {
    remaining: number
    answerBusy: boolean
    submitAnswer: (questionId: string, value: AnswerValue) => void
}

export type VeDichPlayerProps =
    | { variant: VeDichPlayerVariant; phase: "pick"; ctx: PlayerCore }
    | { variant: "rieng"; phase: "play"; ctx: VeDichRiengPlayerCtx }
    | { variant: "chung"; phase: "play"; ctx: VeDichChungPlayerCtx }

export function VeDichAOCPlayer(props: VeDichPlayerProps) {
    if (props.phase === "pick") {
        return <VeDichPickPlayer variant={props.variant} ctx={props.ctx} />
    }
    if (props.variant === "rieng") return <VeDichPlayRieng ctx={props.ctx} />
    return <VeDichPlayChung ctx={props.ctx} />
}

function VeDichPickPlayer({ variant, ctx }: { variant: VeDichPlayerVariant; ctx: PlayerCore }) {
    const { v } = ctx
    const rieng = variant === "rieng"
    const board = v.board ?? []
    const myPicks = v.me.pendingPicks
    // The LED view carries no per-player `me.pendingPicks` (audience.ts:21), so the staged set
    // is read off the public board, where `pending` marks this turn's picks until Xác nhận —
    // in the turn's own pick order, not the board's band order.
    const stagedIds = myPicks ?? pendingPicksOf(board, v.console?.turnQuestions)

    const pickedCells = stagedIds.flatMap((id) => {
        const cell = board.find((c) => c.questionId === id)
        if (!cell) return []
        return [{ id: cell.questionId, value: cell.value }]
    })
    // The turn is individual, so name the picker: the deck never shows whose turn it is.
    const turnName = rieng && v.turnPlayerId ? ctx.nameOf(v.turnPlayerId) : null

    return (
        <PlayerStage
            rail={<Rail view={v} myId={ctx.myId} />}
        >
            <QuestionCard
                round="Về đích"
                mode={rieng ? "Lượt cá nhân" : "Lượt chung"}
                right={
                    <span className="flex items-center gap-[1.2cqw]">
                        {turnName && (
                            <span className="font-sans text-muted-foreground" style={{ fontSize: pt(TYPE.bodySm) }}>
                                Lượt: {turnName}
                            </span>
                        )}
                        <QuestionChips
                            chips={pickedCells.map((cell) => ({
                                id: cell.id,
                                label: String(cell.value),
                                active: true,
                                title: `Đã chọn câu ${cell.value} điểm`,
                            }))}
                        />
                        <Timer remaining={null} />
                    </span>
                }
            >
                {rieng
                    ? <VeDichPickBoard cells={board} pickedIds={myPicks ?? []} values={RIENG_PICK_VALUES} />
                    : <VeDichPickBoard cells={board} pickedIds={myPicks ?? []} />}
            </QuestionCard>
        </PlayerStage>
    )
}

function VeDichPlayRieng({ ctx }: { ctx: VeDichRiengPlayerCtx }) {
    const { v, remaining, myId, flash, answerBusy, submitAnswer, cmdBusy, command, audience } = ctx
    const submissions: SubmissionEntry[] = []
    if (v.me.mySubmission) {
        submissions.push({ kind: "answer", answer: v.me.mySubmission.answer, elapsedS: v.me.mySubmission.elapsedS })
    }
    const openQ = ctx.open[0] ?? null
    const qid = openQ?.questionId ?? null
    const timerRemaining = timerRemainingOf(openQ, remaining)
    let faceSlot: ReactNode = undefined
    if (audience) {
        faceSlot = <AudienceFace options={openQ?.question?.payload.options ?? []} />
    }
    let actionSlot: ReactNode = null
    if (openQ) {
        // The bell is stage furniture: it sits on screen for the whole question so
        // a 5-second window is never a surprise, and the server's `canBuzz` decides
        // whether it is pressable — never the deck's countdown, which renders the
        // deadline and reads 0 while the window is still open (the frame that opens
        // the window lands on the spent answer clock's zero, an unsynced tablet
        // runs ahead, a 250 ms tick expires early). A press the server refuses is
        // pinned next to the button instead of swallowed. A typed answer still
        // takes the slot when the window is one; the LED wall is a spectator and
        // gets no controls.
        if (v.me.canAnswer && openQ.question) {
            actionSlot = (
                <AnswerBand
                    question={openQ.question}
                    answered={v.me.answerState === "answered"}
                    disabled={remaining <= 0}
                    busy={answerBusy}
                    error={flash}
                    onSubmit={(value) => submitAnswer(qid, value)}
                />
            )
        } else if (!audience) {
            const questionId = openQ.questionId
            actionSlot = (
                <div className="flex w-full items-center gap-[1.2cqw]">
                    <button
                        type="button"
                        onClick={() => command({ type: "buzz", questionId })}
                        disabled={v.me.canBuzz !== true || cmdBusy}
                        // As wide as the question card above it: the bell is the one press
                        // a contestant has to find without looking.
                        className="flex h-[3.3cqw] w-full items-center justify-center gap-[0.8cqw] rounded-lg bg-destructive px-[2cqw] font-sans text-base font-bold uppercase text-destructive-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60"
                        style={{ borderRadius: STRIP_R }}
                        title={COPY.buzz}
                    >
                        <Hand className="size-4" aria-hidden /> {COPY.buzz}
                    </button>
                    {flash && (
                        <span
                            role="alert"
                            className="font-sans font-semibold text-destructive"
                            style={{ fontSize: pt(TYPE.bodySm) }}
                        >
                            {flash}
                        </span>
                    )}
                </div>
            )
        }
    }
    return (
        <SelfCueProvider view={v} myId={myId}>
        <PlayerStage
            rail={<Rail view={v} myId={myId} currentQid={qid || null} />}
        >
            <QuestionCard
                round="Về đích"
                mode="Lượt cá nhân"
                right={
                    <span className="flex items-center gap-[1.2cqw]">
                        <QuestionChips chips={playerTurnChips(v)} />
                        <Timer remaining={timerRemaining} />
                    </span>
                }
                question={openQ?.question?.questionText ?? null}
                media={openQ?.question?.media ?? null}
                face={faceSlot}
            />
            {actionSlot}
            <SubmissionLog entries={submissions} />
        </PlayerStage>
        </SelfCueProvider>
    )
}

function VeDichPlayChung({ ctx }: { ctx: VeDichChungPlayerCtx }) {
    const { v, remaining, myId, flash, answerBusy, submitAnswer, audience } = ctx
    const submissions: SubmissionEntry[] = []
    if (v.me.mySubmission) {
        submissions.push({ kind: "answer", answer: v.me.mySubmission.answer, elapsedS: v.me.mySubmission.elapsedS })
    }
    const openQ = ctx.open[0] ?? null
    const qid = openQ?.questionId ?? null
    const timerRemaining = timerRemainingOf(openQ, remaining)
    return (
        <SelfCueProvider view={v} myId={myId}>
        <PlayerStage
            rail={<Rail view={v} myId={myId} currentQid={qid || null} />}
        >
            <QuestionCard
                round="Về đích"
                mode="Lượt chung"
                right={
                    <span className="flex items-center gap-[1.2cqw]">
                        <QuestionChips chips={playerTurnChips(v)} />
                        <Timer remaining={timerRemaining} />
                    </span>
                }
                question={openQ?.question?.questionText ?? null}
                media={openQ?.question?.media ?? null}
            />
            {/* The LED wall must never paint an answer box: the audience has nobody to
                answer for, and until now only the `.audience` stylesheet kept the inputs
                off the wall (review F9). The rieng screen gates the same way. */}
            {openQ?.question && !audience && (
                <AnswerBand
                    question={openQ.question}
                    answered={v.me.answerState === "answered"}
                    disabled={remaining <= 0}
                    busy={answerBusy}
                    error={flash}
                    typedOnly
                    onSubmit={(value) => submitAnswer(openQ.questionId, value)}
                />
            )}
            <SubmissionLog entries={submissions} />
        </PlayerStage>
        </SelfCueProvider>
    )
}
