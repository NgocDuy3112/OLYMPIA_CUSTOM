import { AnswerBand, PlayerStage, QuestionCard, QuestionStepper, Rail, Timer, type PlayerCore , SubmissionLog, type SubmissionEntry } from "../player-deck"
import type { AnswerValue } from "../types"

type KhoiDongChungPlayerCtx = PlayerCore & {
    remaining: number
    answerBusy: boolean
    submitAnswer: (questionId: string, value: AnswerValue) => void
}

export function KhoiDongChungAOCPlayer({ ctx }: { ctx: KhoiDongChungPlayerCtx }) {
    const { v, remaining, myId, flash, answerBusy, submitAnswer, audience } = ctx
    const facts = v.facts ?? {}
    const submissions: SubmissionEntry[] = []
    if (!audience && v.me.mySubmission) {
        submissions.push({ kind: "answer", answer: v.me.mySubmission.answer, elapsedS: v.me.mySubmission.elapsedS })
    }
    const openQ = ctx.open[0]
    const windowOpen = facts.windowOpen ?? (v.me.windowOpen === true)
    const questionIndex = facts.questionIndex ?? v.me.questionIndex ?? 0
    const questionCount = facts.questionCount ?? v.me.questionCount ?? 6
    const locked = !windowOpen || remaining <= 0
    let timerRemaining: number | null = null
    if (windowOpen) timerRemaining = remaining

    return (
        <PlayerStage
            rail={<Rail view={v} myId={myId} currentQid={openQ?.questionId ?? null} />}
        >
            <QuestionCard
                round="Khởi động"
                mode="Lượt chung"
                right={
                    <>
                        <QuestionStepper
                            total={questionCount}
                            done={questionIndex}
                            active={questionIndex}
                            next={questionIndex + 1}
                            onAdvance={undefined}
                            showDone={false}
                        />
                        <Timer remaining={timerRemaining} />
                    </>
                }
                question={openQ?.question?.questionText ?? ""}
                media={openQ?.question?.media ?? null}
            />
            {openQ && !audience && (
                <AnswerBand
                    question={openQ.question}
                    answered={v.me.answerState === "answered"}
                    disabled={locked}
                    busy={answerBusy}
                    error={flash}
                    onSubmit={(value) => submitAnswer(openQ.questionId, value)}
                />
            )}
            <SubmissionLog entries={submissions} />
        </PlayerStage>
    )
}
