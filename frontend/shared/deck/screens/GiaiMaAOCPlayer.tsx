import type { ReactNode } from "react"
import { useCountdown, type ServerClock } from "@shared/lib/clock"
import { AnswerBand, AnswerBandIdle, HintBars, KeywordBox, KeywordLengthBanner, PlayerStage, QuestionCard, Rail, SubmissionLog, Timer, type PlayerCore, type SubmissionEntry } from "../player-deck"
import { STRIP_R, TYPE, pt } from "../geometry"
import type { AnswerValue } from "../types"
import { SelfCueProvider } from "../self-cues"

type GiaiMaPlayerCtx = PlayerCore & {
    remaining: number
    clock: ServerClock
    answerBusy: boolean
    submitAnswer: (questionId: string, value: AnswerValue) => void
    keywordBusy: boolean
    submitKeyword: (questionId: string, text: string) => void
}

export function GiaiMaAOCPlayer({ ctx }: { ctx: GiaiMaPlayerCtx }) {
    const { v, remaining, myId, flash, answerBusy, submitAnswer, keywordBusy, submitKeyword, audience } = ctx
    const hintWindow = ctx.open[0] ?? null
    const keyword = v.keyword
    const facts = v.facts ?? {}
    const eliminated = v.me.eliminated === true
    const codeLength = v.keywordLength
    const keywordRemaining = useCountdown(v.keywordDeadlineAt, ctx.clock)
    const keywordSubmitted = v.me.keywordLocked === true
    const hintIds = facts.hintIds ?? []
    const pickedIds = facts.hintsPicked ?? []
    const pickedTiles = hintIds
        .map((id, index) => (pickedIds.includes(id) ? index : -1))
        .filter((index) => index >= 0)
    const openHintIndex = hintIds.indexOf(facts.openHintId ?? "")
    const openTile = openHintIndex >= 0 ? openHintIndex : v.me.openTile ?? null

    let keywordSlot: ReactNode = null
    if (audience) {
        keywordSlot = null
    } else if (eliminated) {
        keywordSlot = (
            <span className="flex h-[3.3cqw] items-center rounded-lg bg-destructive/10 px-[1.2cqw] font-sans font-semibold text-destructive ring-1 ring-destructive/30" style={{ fontSize: pt(TYPE.bodySm), borderRadius: STRIP_R }}>
                Bạn không giải được từ khóa — bị loại vòng này
            </span>
        )
    } else if (keyword && !keywordSubmitted) {
        keywordSlot = (
            <div data-log-question={keyword.questionId}>
                <KeywordBox
                    busy={keywordBusy}
                    onSubmit={(text) => submitKeyword(keyword.questionId, text)}
                />
            </div>
        )
    }

    const submissions: SubmissionEntry[] = []
    if (!audience && v.me.mySubmission) {
        submissions.push({ kind: "answer", answer: v.me.mySubmission.answer, elapsedS: v.me.mySubmission.elapsedS })
    }
    if (!audience && v.me.myKeywordSubmission) {
        submissions.push({ kind: "keyword", answer: v.me.myKeywordSubmission.answer, elapsedS: v.me.myKeywordSubmission.elapsedS })
    }

    let timerRemaining: number | null = null
    if (v.keywordDeadlineAt !== null) timerRemaining = keywordRemaining
    else if (hintWindow) {
        if (hintWindow.deadlineAt) timerRemaining = remaining
    }
    let questionText: string | null = null
    if (hintWindow) questionText = hintWindow.question?.questionText ?? null
    let answerSlot: ReactNode = <AnswerBandIdle />
    if (audience) answerSlot = null
    else if (keywordSubmitted) answerSlot = null
    else if (hintWindow && hintWindow.deadlineAt) {
        answerSlot = (
            <AnswerBand
                question={hintWindow.question}
                answered={v.me.answerState === "answered"}
                disabled={remaining <= 0}
                busy={answerBusy}
                error={flash}
                onSubmit={(value) => submitAnswer(hintWindow.questionId, value)}
            />
        )
    }

    return (
        <SelfCueProvider view={v} myId={myId}>
        <PlayerStage
            rail={<Rail view={v} myId={myId} currentQid={hintWindow?.questionId ?? keyword?.questionId ?? null} />}
        >
            <KeywordLengthBanner length={codeLength} kind={v.keywordKind} code={v.keywordCode ?? null} />

            <HintBars
                tiles={facts.hintIds ?? undefined}
                openTile={openTile}
                pickedTiles={pickedTiles}
                verdicts={v.me.hintVerdicts}
                answers={v.hintAnswers}
            />

            <QuestionCard
                round="Giải mã"
                size={TYPE.digit}
                right={<Timer remaining={timerRemaining} size={TYPE.timerSm} />}
                question={questionText}
                height="flex-1"
            />
            <div className="flex w-full flex-col gap-[0.7cqw]">
                {answerSlot}
                {keywordSlot}
                <SubmissionLog entries={submissions} />
            </div>
        </PlayerStage>
        </SelfCueProvider>
    )
}
