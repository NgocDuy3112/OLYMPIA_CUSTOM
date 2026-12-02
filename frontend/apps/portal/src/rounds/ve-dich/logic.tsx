import type { ConsoleFacts } from "@/components/stage/deck"
import type { VeDichConsole } from "@/lib/live"
import { screenCore, type HetLuotFacts, type RoundAction, type RoundModule } from "@/rounds/types"
import { VeDichChungAOCController, type VeDichChungCtx } from "./VeDichChungAOCController"
import { VeDichChungPickAOCController, type VeDichChungPickCtx } from "./VeDichChungPickAOCController"
import { VeDichRiengPickAOCController, type VeDichRiengPickCtx } from "./VeDichRiengPickAOCController"
import { VeDichRiengAOCController, type VeDichRiengCtx } from "./VeDichRiengAOCController"


function veDichConsole(f: ConsoleFacts): VeDichConsole | null {
    if (f.v.console?.roundId !== "ve-dich") return null
    return f.v.console.console
}

function pickCtx(f: ConsoleFacts): VeDichChungPickCtx & VeDichRiengPickCtx {
    return {
        ...screenCore(f),
        questions: f.v.questions,
        consoleVeDich: veDichConsole(f),
        setSelectedPlayer: f.setSelectedPlayer,
    }
}

function chungCtx(f: ConsoleFacts): VeDichChungCtx {
    const consoleVeDich = veDichConsole(f)
    return {
        ...screenCore(f),
        v: f.v,
        remaining: f.remaining,
        consoleVeDich,
        target: f.target,
        setVerdict: f.setVerdict,
        clearVerdict: f.clearVerdict,
        setSelectedPlayer: f.setSelectedPlayer,
        verdictOf: f.verdictOf,
        hetLuot: f.hetLuot,
        rows: f.rows,
    }
}

function riengCtx(f: ConsoleFacts): VeDichRiengCtx {
    return chungCtx(f)
}

export function hetLuotAction(facts: HetLuotFacts): RoundAction | null {
    // Phase 1's turn is the whole shared batch, so "Hết lượt" closes its question.
    if (facts.phase !== 2) return { kind: "ve-dich.closeQuestion" }

    // Phase 2's turn ends here: the engine clears the picks and the console falls
    // back to the pick screen for whoever plays next (VeDichTurn.AdvanceTurn).
    return { kind: "ve-dich.advanceTurn" }
}

export const veDichAOC: RoundModule = {
    render: (f) => {
        const consoleView = veDichConsole(f)
        if (f.v.projection.open.length === 0) {
            if (consoleView?.phase === 2) {
                if (!consoleView.picksConfirmed) return <VeDichRiengPickAOCController ctx={pickCtx(f)} />
                return <VeDichRiengAOCController ctx={riengCtx(f)} />
            }
            if (consoleView?.picksConfirmed) return <VeDichChungAOCController ctx={chungCtx(f)} />
            return <VeDichChungPickAOCController ctx={pickCtx(f)} />
        }
        if (consoleView?.phase === 2) return <VeDichRiengAOCController ctx={riengCtx(f)} />
        return <VeDichChungAOCController ctx={chungCtx(f)} />
    },
    railVariant: ({ veDichPhase }) => {
        if (veDichPhase === 2) return "compact"
        return "answers"
    },
    endRoundPlan: (): RoundAction[] => [],
    hetLuotAction,
}
