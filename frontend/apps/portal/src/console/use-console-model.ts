import { useEffect, useState } from "react"
import type { ConsoleFacts } from "@/components/stage/deck"
import { railVariantOf, roundModuleOf, tieBreakModule, type RoundModule } from "@/rounds"
import { postControl, useLobby, type GiaiMaConsole, type KhoiDongConsole, type LobbyData, type MatchController, type VeDichConsole } from "@/lib/live"
import { useMe } from "@/lib/session"
import { useTransitionMatch } from "@/lib/tournament"
import { startAction } from "@/lib/live-actions"
import type { QuestionMark } from "@shared/wire/live"
import type { HostBroadcast } from "@shared/lib/rtc"
import { ApiError } from "@shared/lib/api"
import { setGlow, roundGlowOf, glowKeyOf } from "@shared/lib/glow"
import { useConsoleTransport } from "./model/use-console-transport"
import type { AssistantSurface } from "./model/use-console-assistant"
import { useConsoleJudging } from "./model/use-console-judging"
import { useConsoleCommits } from "./model/use-console-commits"
import { useConsoleNav } from "./model/use-console-nav"
import { useConsolePlans } from "./model/use-console-plans"
import { useConsoleAdjust } from "./model/use-console-adjust"
import { navigatorStartPlan } from "./navigator-plan"
import { railCardsOf } from "./lib/rail-cards"
import { verdictSeatsOf } from "./lib/judging"
import { lobbyViewOf } from "./lib/lobby-view"
import { consoleFactsOf } from "./lib/facts"
import { readinessOf } from "./lib/phase"

function startRefusal(error: Error): string {
    let details: string[] = []
    if (error instanceof ApiError) details = error.details ?? []
    return [error.message, ...details].join(" — ")
}

export interface ConsoleControl {
    matchId: string
    blocked: boolean
    holding: boolean
    controllerName: string | null
    /** The other desk still answers its heartbeat; false means it went quiet. */
    controllerAnswering: boolean
    takeover: () => void
}

type ConsoleModel = {
    /** Verdict and points each seat holds per question, for the regrade form of every phase. */
    questionMarks: QuestionMark[]
    adjustFor: string | null
    adjustPending: boolean
    adjustError: string | null
    openAdjust: (userId: string) => void
    closeAdjust: () => void
    submitAdjust: (delta: number, reason: string) => void
    regradeFor: string | null
    regradePending: boolean
    regradeError: string | null
    openRegrade: (userId: string) => void
    closeRegrade: () => void
    submitRegrade: (questionId: string, delta: number) => void
    control: ConsoleControl
} & (
    | { phase: "loading" }
    | { phase: "error"; message: string; retry: () => void }
    | {
        phase: "not-live"
        lobby: LobbyData
        onStart: (roundId: string, phase?: 1 | 2) => void
        busy: boolean
        startError: string | null
    }
    | {
        phase: "lobby"
        lobby: LobbyData
        onStart: (roundId: string, phase?: 1 | 2) => void
        busy: boolean
        startError: string | null
        host: HostBroadcast
        endMatch: () => void
        endingMatch: boolean
    }
    | { phase: "deck"; facts: ConsoleFacts; roundModule: RoundModule | null; host: HostBroadcast; assistant: AssistantSurface }
)

export function useConsoleModel(tournamentId: string, matchId: string): ConsoleModel {
    const transport = useConsoleTransport(tournamentId, matchId)
    const { live, writer, v, projection, roundId, stage, open, questions, table, byId, peers, peerControls, send, sendChain } = transport

    const nav = useConsoleNav()
    const transition = useTransitionMatch(tournamentId)
    const [starting, setStarting] = useState(false)
    const [startError, setStartError] = useState<string | null>(null)

    const consoleState = v?.console ?? null
    let consoleGiaiMa: GiaiMaConsole | null = null
    if (consoleState?.roundId === "giai-ma") consoleGiaiMa = consoleState.console
    let consoleVeDich: VeDichConsole | null = null
    if (consoleState?.roundId === "ve-dich") consoleVeDich = consoleState.console

    const judging = useConsoleJudging({
        roundId,
        questions,
        openIds: open.map((q) => q.questionId),
        answerRows: v?.projection.answers ?? [],
        send,
        verdictSeats: verdictSeatsOf(roundId, consoleVeDich),
    })
    const { rows, keywordRows, judgingId, resolvingId, keywordQuestionId, selectedIds, target } = judging
    const commits = useConsoleCommits({
        roundId,
        rows,
        keywordRows,
        openCount: open.length,
        judgingId,
        keywordQuestionId,
        selectedIds,
        send,
        sendChain,
    })
    let consoleKhoiDong: KhoiDongConsole | null = null
    if (consoleState?.roundId === "khoi-dong") consoleKhoiDong = consoleState.console
    let veDichPhase: 1 | 2 | null = null
    if (consoleVeDich) veDichPhase = consoleVeDich.phase
    const railVariant = railVariantOf({ roundId, stage, veDichPhase })

    const readiness = readinessOf({
        entered: nav.entered,
        atWaiting: nav.atWaiting,
        roundId,
        stage,
        viewPainted: projection !== undefined,
        transportRefused: live.isError && !v,
    })
    const lobby = useLobby(tournamentId, matchId, readiness.waiting, live.streamStatus)

    let stagePhase: 1 | 2 | null = null
    if (stage === "phase1") stagePhase = 1
    if (stage === "phase2") stagePhase = 2
    const plans = useConsolePlans({
        transport,
        judging,
        veDich: consoleVeDich,
        currentPhase: stagePhase,
        lobby: lobby.data ?? null,
        nav,
        onStartError: setStartError,
    })

    const adjust = useConsoleAdjust({ sendScore: transport.sendScore, projection })
    // The regrade form lists every question of the match, in the lobby as well as on a
    // round screen, so the marks ride along on the model instead of the deck facts.
    const questionMarks: QuestionMark[] = projection?.questionMarks ?? []

    const me = useMe()
    const controller: MatchController | null = v?.controller ?? null
    const myId = me.data?.id ?? null
    // Another name on the match — answering or quiet — makes this console a viewer. A lease
    // that ran out no longer frees the seat: the only way in is the banner's takeover, so a
    // desk never loses the match to a timer while it is in the middle of a round.
    const blocked = controller !== null && myId !== null && controller.id !== myId
    let controllerName: string | null = null
    let controllerAnswering = false
    if (blocked) {
        if (controller !== null) controllerName = controller.name
        if (controller !== null) controllerAnswering = controller.active
    }
    const control: ConsoleControl = {
        matchId,
        blocked,
        holding: !blocked,
        controllerName,
        controllerAnswering,
        takeover: () => {
            void postControl(tournamentId, matchId, true).catch(() => {})
        },
    }

    const liveLoaded = v !== undefined
    useEffect(() => {
        if (!tournamentId || !matchId) return
        // Wait for the first read: claiming before it would steal a match another desk
        // already holds. Watching is not claiming — the holder keeps the lease.
        if (!liveLoaded || control.blocked) return
        const ping = () => {
            void postControl(tournamentId, matchId, false).catch(() => {})
        }
        ping()
        const timer = setInterval(ping, 10_000)
        return () => clearInterval(timer)
    }, [tournamentId, matchId, liveLoaded, control.blocked])

    const endMatch = async () => {
        if (transition.isPending) return
        try {
            await transition.mutateAsync({ matchId, status: "FINISHED" })
            setStartError(null)
            void live.refetch()
        } catch (error) {
            let cause = new Error("Không kết thúc được trận")
            if (error instanceof Error) cause = error
            setStartError(startRefusal(cause))
        }
    }

    const prepareLobby = (l: LobbyData): LobbyData =>
        lobbyViewOf({ lobby: l, stagePhase, videoOf: (id) => peers.get(id)?.video ?? null, peerControls })

    if (live.isPending) return { phase: "loading", control, questionMarks, ...adjust }

    if (!v || !projection) {
        if (lobby.data) {
            const startFromWaiting = async (roundId: string, phase?: 1 | 2) => {
                if (control.blocked) return
                if (starting) return
                setStarting(true)
                setStartError(null)
                setGlow(roundGlowOf(roundId))
                try {
                    await transition.mutateAsync({ matchId, status: "LIVE" })
                    const fresh = await live.refetch()
                    if (fresh.data === undefined) throw new Error("Trận chưa sẵn sàng — thử lại.")

                    const plan = navigatorStartPlan(
                        lobby.data,
                        roundId,
                        startAction(roundId, { phase, playerIds: lobby.data.table.map((row) => row.id), questions })
                    )
                    for (const action of plan) {
                        await writer.mutateAsync(action)
                    }
                    nav.enterRound()
                } catch (error) {
                    setGlow(glowKeyOf(v?.roundId ?? "", projection?.stage ?? "pending"))
                    let refusal: Error = new Error("Không bắt đầu được vòng")
                    if (error instanceof Error) refusal = error
                    setStartError(startRefusal(refusal))
                } finally {
                    setStarting(false)
                }
            }

            return {
                ...adjust,
                questionMarks,
                control,
                phase: "not-live",
                lobby: prepareLobby(lobby.data),
                onStart: (roundId: string, phase?: 1 | 2) => void startFromWaiting(roundId, phase),
                busy: starting,
                startError,
            }
        }
        return {
            ...adjust,
            questionMarks,
            control,
            phase: "error",
            message: live.error?.message ?? "Không đọc được trạng thái vòng thi",
            retry: live.refetch,
        }
    }

    if (!readiness.roundScreenReady && lobby.data) {
        return {
            ...adjust,
            questionMarks,
            control,
            phase: "lobby",
            lobby: prepareLobby(lobby.data),
            endMatch,
            endingMatch: transition.isPending,
            onStart: (roundId: string, phase?: 1 | 2) => {
                if (control.blocked) return
                setGlow(roundGlowOf(roundId))
                plans.onStart(roundId, phase)
            },
            busy: writer.isPending,
            startError,
            host: transport.host,
        }
    }

    const railQ = judgingId ?? resolvingId
    let railQuestion: ReturnType<typeof byId> = null
    if (railQ) railQuestion = byId(railQ)
    const baseCards = railCardsOf({
        table,
        rows,
        answerRows: v?.projection.answers ?? [],
        roundId,
        railVariant,
        railQ,
        railQuestion,
        judgingId,
        resolvingId,
        target,
        selectedIds,
        overrides: judging.overrides,
        videoOf: (id) => peers.get(id)?.video ?? null,
        peerControls,
        keywordQuestionId: judging.keywordQuestionId,
        voice: v?.projection.voice ?? null,
        giaiMa: consoleGiaiMa,
        veDich: consoleVeDich,
        khoiDong: consoleKhoiDong,
        selectedPlayerId: projection.selectedPlayerId ?? null,
    })

    // A viewer may look, not touch: the dialogs behind the rail's score clicks would only
    // collect a write the server refuses.
    const watchedAdjust = control.blocked
        ? { ...adjust, openAdjust: () => {}, openRegrade: () => {} }
        : adjust

    const facts = consoleFactsOf({
        transport,
        baseCards,
        stage,
        judging,
        commits,
        plans,
        openAdjust: watchedAdjust.openAdjust,
        openRegrade: watchedAdjust.openRegrade,
    })
    const roundModule = projection.tiebreak !== undefined ? tieBreakModule : roundModuleOf(roundId)
    return {
        phase: "deck",
        control,
        facts,
        roundModule,
        host: transport.host,
        assistant: transport.assistant,
        ...watchedAdjust,
        questionMarks,
    }
}
