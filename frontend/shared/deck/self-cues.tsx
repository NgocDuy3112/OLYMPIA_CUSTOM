import type { ReactNode } from "react"
import { ActionFlashContext, useActionFlash, type ActionFlash } from "./action-flash"
import { selfCueSignals } from "./self-cue-signals"
import type { PlayerView } from "./types"

/** Plays this seat's own cues on its own card — the contestant's side of the console's ring. */
export function SelfCueProvider({ view, myId, children }: {
    view: PlayerView | undefined
    myId: string | null
    children: ReactNode
}) {
    const flash: ActionFlash | null = useActionFlash(selfCueSignals(view, myId))
    return <ActionFlashContext.Provider value={flash}>{children}</ActionFlashContext.Provider>
}
