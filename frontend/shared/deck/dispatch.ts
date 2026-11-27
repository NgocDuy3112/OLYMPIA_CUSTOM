import { createRoundRegistry } from "../rounds/registry"
import { isKnownRound, isWaitingStage } from "./geometry"
import { khoiDongScreenOf } from "./khoi-dong"
import type { LayoutKey, PlayerView } from "./types"

export type PlayerScreen = "lobby" | LayoutKey

type ScreenView = Pick<PlayerView, "roundId" | "stage" | "open" | "console" | "board">

interface ScreenModule {
    screenOf: (view: ScreenView) => LayoutKey
}

/**
 * Once the console confirms the picks the board is closed for good
 * (rules.md §7.4) — the player waits on the screen of the phase the
 * room is playing, even before the next question opens.
 */
function veDichScreen(view: ScreenView): LayoutKey {
    const { stage, open } = view
    if (open.length > 0) {
        if (stage === "phase2") return "ve-dich-rieng"
        return "ve-dich-chung"
    }
    if (view.console?.picksConfirmed === true) {
        if (stage === "phase2") return "ve-dich-rieng"
        return "ve-dich-chung"
    }
    return "ve-dich-pick"
}

const SCREENS = createRoundRegistry<ScreenModule>({
    "khoi-dong": { screenOf: (view) => khoiDongScreenOf(view.stage) },
    "giai-ma": { screenOf: () => "giai-ma" },
    "but-pha": { screenOf: () => "but-pha" },
    "ve-dich": { screenOf: veDichScreen },
})

export function playerScreenOf(view: ScreenView): PlayerScreen {
    const { roundId, stage } = view

    if (!isKnownRound(roundId)) return "lobby"
    if (isWaitingStage(stage)) return "lobby"

    const module = SCREENS.of(roundId)
    if (module === null) throw new Error(`round "${roundId}" is known but has no player screen`)
    return module.screenOf(view)
}
