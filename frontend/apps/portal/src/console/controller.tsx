import type { ReactNode } from "react"
import { Badges, StageLayout } from "@/components/stage/deck"
import { StageShell } from "@shared/deck/stage-shell"
import { Lobby } from "@shared/deck/lobby"
import { ROUND_LABEL, pt } from "@shared/deck/geometry"
import { useGlow, glowKeyOf, type GlowKey } from "@shared/lib/glow"
import { Button } from "@shared/ui/button"
import { AdjustScoreDialog } from "./AdjustScoreDialog"
import { AssistantSheet } from "./AssistantSheet"
import { RegradeDialog } from "./RegradeDialog"
import { useConsoleModel, type ConsoleControl } from "./use-console-model"
import { ConsoleControlContext } from "./control-context"

function ControlBanner({ control }: { control: ConsoleControl }) {
    if (!control.blocked) return null
    return (
        <div
            role="status"
            className="absolute inset-x-0 top-0 z-40 flex flex-wrap items-center justify-center gap-3 border-b border-amber-500/40 bg-amber-500/10 px-3 py-2 text-center font-sans text-xs font-medium text-amber-800 backdrop-blur dark:text-amber-300"
        >
            <span>
                Chế độ xem — <b>{control.controllerName}</b> đang điều khiển trận này. Mỗi trận
                chỉ có một người điều hành; bạn xem được toàn bộ màn hình nhưng không bấm được.
            </span>
            <Button size="sm" variant="outline" onClick={control.takeover}>
                Nhận quyền điều khiển
            </Button>
        </div>
    )
}


/** The LED view in another tab: what the room sees, with no controls to press. */
function AudienceLink({ tournamentId, matchId }: { tournamentId: string; matchId: string }) {
    return (
        <a
            href={`/tournaments/${tournamentId}/matches/${matchId}/audience`}
            target="_blank"
            rel="noreferrer"
            title="Mở màn hình khán giả ở tab mới"
            className="absolute bottom-[1.2cqw] right-[1.2cqw] z-40 rounded-lg border border-border bg-card/85 px-[0.9cqw] py-[0.5cqw] font-sans text-muted-foreground backdrop-blur transition-colors hover:text-foreground"
            style={{ fontSize: pt(12) }}
        >
            Màn hình khán giả
        </a>
    )
}

export function Controller({ tournamentId, matchId }: { tournamentId: string; matchId: string }) {
    const model = useConsoleModel(tournamentId, matchId)
    let glowKey: GlowKey = "lobby"
    if (model.phase === "deck") glowKey = glowKeyOf(model.facts.v.roundId, model.facts.stage)
    useGlow(glowKey)

    if (model.phase === "loading") {
        return (
            <StageShell fullHeight>
                <div role="status" className="flex h-full items-center justify-center font-sans text-sm text-muted-foreground">
                    Đang tải vòng thi…
                </div>
            </StageShell>
        )
    }

    if (model.phase === "error") {
        return (
            <StageShell fullHeight>
                <div role="alert" className="flex h-full items-center justify-center p-8 font-sans text-sm text-destructive">
                    {model.message}
                </div>
            </StageShell>
        )
    }

    if (model.phase === "not-live") {
        return (
            <StageShell fullHeight>
                <ControlBanner control={model.control} />
                <AudienceLink tournamentId={tournamentId} matchId={matchId} />

                <Lobby
                    data={model.lobby}
                    mc={{
                        canStart: !model.control.blocked,
                        opensMatch: true,
                        busy: model.busy,
                        onStart: model.onStart,
                    }}
                    hint={
                        <span className="flex max-w-[60cqw] flex-col items-center gap-[0.8cqw]">
                            <span>Trận chưa LIVE — chọn vòng để bắt đầu (trận sẽ được mở cùng lúc).</span>
                            {model.startError && (
                                <span role="alert" className="text-destructive" style={{ fontSize: pt(12) }}>
                                    {model.startError}
                                </span>
                            )}
                        </span>
                    }
                />
            </StageShell>
        )
    }

    if (model.phase === "lobby") {
        let startErrorHint: ReactNode = undefined
        if (model.startError) {
            startErrorHint = (
                <span role="alert" className="text-destructive">
                    {model.startError}
                </span>
            )
        }
        return (
            <StageShell fullHeight>
                <ControlBanner control={model.control} />
                <AudienceLink tournamentId={tournamentId} matchId={matchId} />
                <Lobby
                    data={model.lobby}
                    mc={{
                        canStart: !model.control.blocked,
                        busy: model.busy,
                        onStart: model.onStart,
                        ...(model.control.blocked ? {} : { onEndMatch: model.endMatch }),
                        endingMatch: model.endingMatch,
                    }}
                    hint={startErrorHint}
                />
            </StageShell>
        )
    }

    const { facts, roundModule } = model
    let screen: ReactNode = (
        <StageLayout>
            <Badges round={ROUND_LABEL[facts.v.roundId] ?? facts.v.roundId} />
            <p className="font-sans text-muted-foreground" style={{ fontSize: pt(14) }}>
                Đang chờ dữ liệu vòng…
            </p>
        </StageLayout>
    )
    if (roundModule) screen = roundModule.render(facts)
    return (
        <ConsoleControlContext.Provider value={model.control}>
            <StageShell fullHeight>
                <ControlBanner control={model.control} />
                <AudienceLink tournamentId={tournamentId} matchId={matchId} />
                {screen}
                {!model.control.blocked && <AssistantSheet surface={model.assistant} />}
                {model.adjustFor && (
                    <AdjustScoreDialog
                        playerName={facts.baseCards.find((c) => c.id === model.adjustFor)?.name ?? model.adjustFor}
                        pending={model.adjustPending}
                        error={model.adjustError}
                        onCancel={model.closeAdjust}
                        onSubmit={model.submitAdjust}
                    />
                )}
                {model.regradeFor && (
                    <RegradeDialog
                        playerName={facts.baseCards.find((c) => c.id === model.regradeFor)?.name ?? model.regradeFor}
                        pending={model.regradePending}
                        error={model.regradeError}
                        rows={(facts.v.projection.answers ?? [])
                            .filter((a) => a.userId === model.regradeFor)
                            .map((a) => ({
                                questionId: a.questionId,
                                text: facts.byId(a.questionId)?.questionText ?? a.questionId,
                                points: a.pointsAwarded ?? 0,
                                roundId: facts.byId(a.questionId)?.roundId ?? "",
                                verdict: a.verdict ?? null,
                            }))}
                        onCancel={model.closeRegrade}
                        onSubmit={model.submitRegrade}
                    />
                )}
            </StageShell>
        </ConsoleControlContext.Provider>
    )
}
