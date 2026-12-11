import { AnswerBand, PlayerStage, QuestionCard, QuestionStepper, Rail, Timer, type PlayerCore , SubmissionLog, type SubmissionEntry } from "../player-deck"
import type { AnswerValue } from "../types"
import { timerRemainingOf } from "@shared/lib/clock"

type ButPhaPlayerCtx = PlayerCore & {
    remaining: number
    answerBusy: boolean
    submitAnswer: (questionId: string, value: AnswerValue) => void
}

const TOTAL_QUESTIONS = 4

export function ButPhaAOCPlayer({ ctx }: { ctx: ButPhaPlayerCtx }) {
    const { v, remaining, myId, flash, answerBusy, submitAnswer, audience } = ctx
    const submissions: SubmissionEntry[] = []
    if (!audience && v.me.mySubmission) {
        submissions.push({ kind: "answer", answer: v.me.mySubmission.answer, elapsedS: v.me.mySubmission.elapsedS })
    }
    const openQ = ctx.open[0] ?? null
    let active: number | null = null
    let done = 0
    let next: number | null = null
    if (openQ) {
        if (openQ.question) {
            active = openQ.question.position
            done = active
            next = active + 1
            if (next >= TOTAL_QUESTIONS) next = active
        }
    }
    if (ctx.stage === "ended") {
        done = TOTAL_QUESTIONS
        active = null
        next = null
    }
    const timerRemaining = timerRemainingOf(openQ, remaining)
    return (
        <PlayerStage
            rail={<Rail view={v} myId={myId} currentQid={openQ?.questionId ?? null} />}
        >
            <QuestionCard
                round="Bứt phá"
                right={
                    <>
                        <QuestionStepper total={TOTAL_QUESTIONS} done={done} active={active} next={next} showDone={false} />
                        <Timer remaining={timerRemaining} />
                    </>
                }
                question={openQ?.question?.questionText ?? null}
                media={openQ?.question?.media ?? null}
            />
            {openQ && !audience && (
                <AnswerBand
                    question={openQ.question}
                    answered={v.me.answerState === "answered"}
                    disabled={remaining <= 0}
                    busy={answerBusy}
                    error={flash}
                    onSubmit={(value) => submitAnswer(openQ.questionId, value)}
                />
            )}
            <SubmissionLog entries={submissions} />
        </PlayerStage>
    )
}
