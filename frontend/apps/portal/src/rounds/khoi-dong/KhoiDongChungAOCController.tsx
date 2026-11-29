import { ConsoleStage, QuestionCard, QuestionStepper, Rail, Timer } from "@/components/stage/deck"
import { backToLobbyAction, verdictActions } from "@/components/stage/actions"
import { actionSignalsOf } from "@/console/lib/action-signals"
import type { KhoiDongConsole } from "@/lib/live"
import type { ScreenCore } from "@/rounds/types"
import { COPY } from "@shared/deck/copy"

export type KhoiDongChungCtx = ScreenCore & {
    remaining: number | null
    consoleKhoiDong: KhoiDongConsole | null
    target: string | null
    setSelectedPlayer: (userId: string) => void
}

export function KhoiDongChungAOCController({ ctx }: { ctx: KhoiDongChungCtx }) {
    const { v, remaining, baseCards, flash, consoleKhoiDong, target, toggleSelect, selectedIds, sendChain } = ctx
    const openNow = v.projection.open[0]
    const index = consoleKhoiDong?.questionIndex ?? 0
    const total = consoleKhoiDong?.questionCount || 6
    const nextQuestion = index + 1
    const advanceQuestion = () => ctx.send({ kind: "khoi-dong.nextQuestion" })
    const windowOpen = consoleKhoiDong?.windowOpen ?? false
    let counting = windowOpen
    if (openNow?.deadlineAt && (remaining ?? 0) > 0) counting = true
    let timerRemaining: number | null = null
    if (counting) timerRemaining = remaining

    const gradeable = () => {
        if (selectedIds.size > 0) return [...selectedIds]
        if (target !== null) return [target]
        return []
    }
    const judge = (correct: boolean) => {
        const ids = gradeable()
        if (ids.length === 0) return
        sendChain(ids.map((playerId) => ({ kind: "khoi-dong.judge" as const, playerId, correct })))
    }

    let startWindow: (() => void) | undefined = undefined
    if (!counting) {
        if (openNow) startWindow = () => ctx.send({ kind: "khoi-dong.startWindow" })
    }
    let revealAnswer: (() => void) | undefined = undefined
    if (openNow) {
        revealAnswer = () => ctx.send({ kind: "reveal.answer", questionId: openNow.questionId })
    }
    const questionText: string | null = openNow?.question?.questionText ?? null

    return (
        <ConsoleStage
            rail={<Rail cards={baseCards} onSelect={toggleSelect} onScoreClick={ctx.openRegrade} />}
            actions={[
                {
                    label: COPY.startClock,
                    onClick: startWindow,
                },
                ...verdictActions({ onVerdict: judge }),
                {
                    label: "Đáp án thí sinh",
                    onClick: revealAnswer,
                },
                backToLobbyAction(ctx.backToLobby),
            ]}
            flash={flash}
            actionSignals={actionSignalsOf(v)}
        >
            <QuestionCard
                round="Khởi động"
                mode="Lượt chung"
                right={
                    <span className="flex items-center gap-[1.2cqw]">
                        <QuestionStepper
                            total={total}
                            done={index}
                            active={index}
                            next={nextQuestion}
                            onAdvance={advanceQuestion}
                            showDone={false}
                        />
                        <Timer remaining={timerRemaining} />
                    </span>
                }
                question={questionText}
                media={openNow?.question?.media ?? null}
            />
        </ConsoleStage>
    )
}
