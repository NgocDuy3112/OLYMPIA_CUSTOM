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
import { regradeRowsOf } from "./lib/regrade-rows"
import { useConsoleModel, type ConsoleControl } from "./use-console-model"
import { useRegradeQuestions } from "./model/use-regrade-questions"
import { ConsoleControlContext } from "./control-context"

function ControlBanner({ control }: { control: ConsoleControl }) {
    if (!control.blocked) return null

    // A desk that stopped beating is still the desk in charge — say that out loud, so the
    // way into the match is one press with a name on it rather than a timeout nobody saw.
    let sentence: ReactNode = (
        <span>
            Chế độ xem — <b>{control.controllerName}</b> đang điều khiển trận này. Mỗi trận
            chỉ có một người điều hành; bạn xem được toàn bộ màn hình nhưng không bấm được.
        </span>
    )
    if (!control.controllerAnswering) {
        sentence = (
            <span>
                Chế độ xem — <b>{control.controllerName}</b> vẫn giữ quyền điều khiển nhưng
                console không phản hồi. Trận không tự chuyển sang người khác: nếu người đó
                không quay lại, bấm nhận quyền để tiếp tục.
            </span>
        )
    }

    return (
        <div
            role="status"
            className="absolute inset-x-0 top-0 z-40 flex flex-wrap items-center justify-center gap-3 border-b border-amber-500/40 bg-amber-500/10 px-3 py-2 text-center font-sans text-xs font-medium text-amber-800 backdrop-blur dark:text-amber-300"
        >
            {sentence}
            <Button size="sm" variant="outline" onClick={control.takeover}>
                Nhận quyền điều khiển
            </Button>
        </div>
    )
}


export function Controller({ tournamentId, matchId }: { tournamentId: string; matchId: string }) {
    const model = useConsoleModel(tournamentId, matchId)
    // Fetched only while the regrade form is open: it reads answers the live view keeps
    // stripped until a question opens.
    const regradeQuestions = useRegradeQuestions(tournamentId, matchId, model.regradeFor !== null)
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

    // The lobby is still the desk's screen: a score that is wrong between rounds is fixed
    // here, with a reason on the record, instead of waiting for a question to be open. A
    // match that has not gone LIVE yet takes no writes, so its scores stay read-only.
    const lobbyScoresEditable =
        "lobby" in model && !model.control.blocked && model.lobby.status === "LIVE"
    const lobbyAdjust = model.adjustFor !== null && "lobby" in model ? (
        <AdjustScoreDialog
            playerName={
                model.lobby.table.find((row) => row.id === model.adjustFor)?.displayName
                ?? model.adjustFor
            }
            pending={model.adjustPending}
            error={model.adjustError}
            onCancel={model.closeAdjust}
            onSubmit={model.submitAdjust}
        />
    ) : null

    if (model.phase === "not-live") {
        return (
            <StageShell fullHeight>
                <ControlBanner control={model.control} />

                <Lobby
                    data={model.lobby}
                    mc={{
                        canStart: !model.control.blocked,
                        opensMatch: true,
                        busy: model.busy,
                        onStart: model.onStart,
                    }}
                    onScoreClick={lobbyScoresEditable ? model.openAdjust : undefined}
                    hint={
                        <span className="flex max-w-[60cqw] flex-col items-center gap-[0.8cqw]">
                            <span>Trận chưa LIVE — chọn vòng để bắt đầu (trận sẽ được mở cùng lúc).</span>
                            {lobbyScoresEditable && <span>Bấm vào điểm của thí sinh để cộng/trừ.</span>}
                            {model.startError && (
                                <span role="alert" className="text-destructive" style={{ fontSize: pt(12) }}>
                                    {model.startError}
                                </span>
                            )}
                        </span>
                    }
                />
                {lobbyAdjust}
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
                <Lobby
                    data={model.lobby}
                    mc={{
                        canStart: !model.control.blocked,
                        busy: model.busy,
                        onStart: model.onStart,
                        ...(model.control.blocked ? {} : { onEndMatch: model.endMatch }),
                        endingMatch: model.endingMatch,
                    }}
                    // Between rounds there is no open question to correct, so the score is
                    // the match-level one: cộng/trừ cả trận, with the reason on the record.
                    onScoreClick={lobbyScoresEditable ? model.openAdjust : undefined}
                    hint={startErrorHint}
                />
                {lobbyAdjust}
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

    // Every question of the match, not only the ones this contestant answered: the desk
    // corrects a missing or wrong award on a question nobody touched too.
    const regradeRows = regradeRowsOf(
        regradeQuestions.questions,
        facts.v.projection.questionMarks ?? [],
        model.regradeFor ?? "",
    )

    return (
        <ConsoleControlContext.Provider value={model.control}>
            <StageShell fullHeight>
                <ControlBanner control={model.control} />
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
                        rows={regradeRows}
                        loading={regradeQuestions.pending}
                        loadError={regradeQuestions.error}
                        onCancel={model.closeRegrade}
                        onSubmit={model.submitRegrade}
                    />
                )}
            </StageShell>
        </ConsoleControlContext.Provider>
    )
}
