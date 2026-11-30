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

export function ConsoleStage({ rail, actions, flash, actionSignals, children }: {
    rail?: ReactNode
    actions: StripItem[]
    flash: string | null
    /** The cues this round's actions leave behind. The stage plays the newest one. */
    actionSignals?: ActionSignal[]
    children: ReactNode
}) {
    const control = useContext(ConsoleControlContext)
    const actionFlash = useActionFlash(actionSignals ?? NO_SIGNALS)
    let items = actions
    if (control?.blocked) {
        items = actions.map((item) => ({ ...item, onClick: undefined }))
    }
    // Every cue names a seat today, so it plays on that seat's card (the rail reads the
    // context). The stage keeps the fallback for a cue that names nobody: the middle of
    // the stage, where a round-level action would belong.
    let seatFlash: ActionFlash | null = null
    let stageFlash: ActionFlash | null = null
    if (actionFlash !== null) {
        if (actionFlash.seatId === null) stageFlash = actionFlash
        else seatFlash = actionFlash
    }
    return (
        <>
            <ActionFlashContext.Provider value={seatFlash}>
                <StageLayout rail={control ? <>{rail}<MatchLogPanel matchId={control.matchId} /></> : rail}>
                    {children}
                    <div className="flex min-w-0 flex-wrap items-center gap-[1cqw] overflow-x-auto">
                        <Strip items={items} />
                    </div>
                    <Status error={flash} />
                </StageLayout>
            </ActionFlashContext.Provider>
            <ActionFlashLayer flash={stageFlash} />
        </>
    )
}

const NO_SIGNALS: ActionSignal[] = []
