import { useContext } from "react"
import type { ReactNode } from "react"
import { StageLayout, Status, Strip, type StripItem } from "@shared/deck/stage"
import {
    ActionFlashContext,
    useActionFlash,
    type ActionFlash,
    type ActionSignal,
} from "@shared/deck/action-flash"
import { ActionFlashLayer } from "@shared/deck/action-flash-view"
import { ConsoleControlContext } from "@/console/control-context"
import { MatchLogPanel } from "@/components/stage/match-log-panel"
import { PlayerAlertLayer } from "@/components/stage/player-alert-layer"

export function ConsoleStage({ rail, actions, flash, actionSignals, children }: {
    rail?: ReactNode
    actions: StripItem[]
    flash: string | null
    actionSignals?: ActionSignal[]
    children: ReactNode
}) {
    const control = useContext(ConsoleControlContext)
    const actionFlash = useActionFlash(actionSignals ?? NO_SIGNALS)
    let items = actions
    if (control?.blocked) {
        items = actions.map((item) => ({ ...item, onClick: undefined }))
    }
    let seatFlash: ActionFlash | null = null
    let stageFlash: ActionFlash | null = null
    if (actionFlash !== null) {
        if (actionFlash.seatId === null) stageFlash = actionFlash
        else seatFlash = actionFlash
    }
    return (
        <>
            <ActionFlashContext.Provider value={seatFlash}>
                <StageLayout rail={control
                    ? <>{rail}
                        <MatchLogPanel
                            matchId={control.matchId}
                            tournamentId={control.tournamentId}
                            seats={control.seats}
                            live
                        />
                    </>
                    : rail}>
                    {children}
                    <div className="flex min-w-0 flex-wrap items-center gap-[1cqw] overflow-x-auto">
                        <Strip items={items} />
                    </div>
                    <Status error={flash} />
                </StageLayout>
            </ActionFlashContext.Provider>
            <ActionFlashLayer flash={stageFlash} />
            <PlayerAlertLayer />
        </>
    )
}

const NO_SIGNALS: ActionSignal[] = []
