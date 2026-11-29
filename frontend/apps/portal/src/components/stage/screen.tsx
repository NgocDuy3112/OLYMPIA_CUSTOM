import { useContext } from "react"
import type { ReactNode } from "react"
import { StageLayout, Status, Strip, type StripItem } from "@shared/deck/stage"
import { useActionFlash, type ActionSignal } from "@shared/deck/action-flash"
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
    return (
        <>
            <StageLayout rail={control ? <>{rail}<MatchLogPanel matchId={control.matchId} /></> : rail}>
                {children}
                <div className="flex min-w-0 flex-wrap items-center gap-[1cqw] overflow-x-auto">
                    <Strip items={items} />
                </div>
                <Status error={flash} />
            </StageLayout>
            <ActionFlashLayer flash={actionFlash} />
        </>
    )
}

const NO_SIGNALS: ActionSignal[] = []
