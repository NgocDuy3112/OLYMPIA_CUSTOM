import { useState, type ReactNode } from "react"
import { roundModuleOf, tieBreakModule } from "@/rounds"
import {
    playerScreenOf,
    useLiveAnswer,
    useLiveKeyword,
    useLiveLobby,
    useLiveMatch,
    useLivePlayerCommand,
    type AnswerValue,
    type LivePlayerCommand,
    type LiveView,
    type PlayerScreen,
} from "@/lib/live"
import type { StreamStatus } from "@shared/lib/ws"
import { flashOf } from "@/lib/flash"
import { lobbyHintOf } from "@/lib/lobby-hint"
import { playerCtxOf } from "@/lib/player-ctx"
import { s2QuestionOf } from "@/lib/s2"
import { useCountdown } from "@shared/lib/clock"
import { isWaitingStage } from "@shared/deck/geometry"
import type { PlayerCtx } from "@shared/deck/player-deck"
import { useGlow, glowKeyOf, type GlowKey } from "@shared/lib/glow"
import { useMe } from "@shared/session"

export interface PlayerModel {
    myId: string | null
    v: LiveView | undefined
    failureStatus: number | undefined
    failureMessage: string | undefined
    streamStatus: StreamStatus
    screen: PlayerScreen
    roundId: string
    tiebreak: boolean
    lobbyHint: string
    lobby: ReturnType<typeof useLiveLobby>
    retry: () => void
    ctx: PlayerCtx | null
    render: ((ctx: PlayerCtx) => ReactNode) | null
}

export function usePlayerModel(matchId: string): PlayerModel {
    const me = useMe()
    const live = useLiveMatch(matchId, true)
    const answer = useLiveAnswer(matchId)
    const keywordSubmit = useLiveKeyword(matchId)
    const cmd = useLivePlayerCommand(matchId)

    const [view2, setView2] = useState({ qid: "", idx: 0 })       

    const v = live.view
    let glowKey: GlowKey = "lobby"
    if (v !== undefined) glowKey = glowKeyOf(v.roundId, v.stage)
    useGlow(glowKey, "lobby")
    const open = v?.open ?? []
    const remaining = useCountdown(open[0]?.deadlineAt ?? null, live.clock)
    const oralRemaining = useCountdown(v?.oral?.deadlineAt ?? null, live.clock)
    const myId = me.data?.id ?? null

    let failureStatus = live.failure?.status
    // A refused seat is not a blip to wait out: the view kept from before the refusal would
    // paint a match this account is no longer in (ejected, or the match was deleted).
    const seatGone = failureStatus === 403 || failureStatus === 404
    if (v && !seatGone) failureStatus = undefined
    const matchNotLiveYet = failureStatus === 409
    const noViewToPaint = v === undefined
    const roundNotRunning = isWaitingStage(v?.stage ?? "")
    const matchEnded = noViewToPaint === false && live.failure?.status === 409
    const lobby = useLiveLobby(
        matchId,
        matchNotLiveYet || noViewToPaint || roundNotRunning || matchEnded,
        live.streamStatus
    )
    if (matchEnded && lobby.data?.status === "FINISHED") failureStatus = 409

    const base = {
        myId,
        v,
        failureStatus,
        failureMessage: live.failure?.message,
        streamStatus: live.streamStatus,
        lobby,
        retry: live.refetch,
    }
    if (!v) {
        return { ...base, screen: "lobby", roundId: "", tiebreak: false, lobbyHint: lobbyHintOf("", ""), ctx: null, render: null }
    }

    const roundId = v.roundId
    const stage = v.stage
    const tiebreak = v.tiebreak !== undefined
    const selection = s2QuestionOf({ selection: view2, open, roundId, stage })
    const flash = flashOf(answer.error, keywordSubmit.error, cmd.error)

    const ctx = playerCtxOf({
        v,
        stage,
        remaining,
        oralRemaining,
        clock: live.clock,
        myId,
        flash,
        selection,
        pickS2: (questionId: string, idx: number) => setView2({ qid: questionId, idx }),
        answer: {
            busy: answer.isPending,
            submit: (questionId: string, value: AnswerValue) =>
                answer.mutate({ questionId, value, pressedAt: new Date().toISOString() }),
        },
        keyword: {
            busy: keywordSubmit.isPending,
            submit: (questionId: string, text: string) =>
                keywordSubmit.mutate({
                    questionId,
                    value: { text },
                    pressedAt: new Date().toISOString(),
                }),
        },
        cmd: {
            busy: cmd.isPending,
            run: (action: LivePlayerCommand) =>
                cmd.mutate({ ...action, pressedAt: new Date().toISOString() }),
        },
    })

    return {
        ...base,
        screen: playerScreenOf(v),
        roundId,
        tiebreak,
        lobbyHint: lobbyHintOf(roundId, stage),
        ctx,
        render: tiebreak ? tieBreakModule.render : (roundModuleOf(roundId)?.render ?? null),
    }
}
