import type { ReactNode } from "react"
import { ActionFlashContext, useActionFlash, type ActionFlash } from "./action-flash"
import { selfCueSignals } from "./self-cue-signals"
import type { PlayerView } from "./types"

export function SelfCueProvider({ view, myId, children }: {
    view: PlayerView | undefined
    myId: string | null
    children: ReactNode
}) {
    const flash: ActionFlash | null = useActionFlash(selfCueSignals(view, myId))
    return <ActionFlashContext.Provider value={flash}>{children}</ActionFlashContext.Provider>
}
