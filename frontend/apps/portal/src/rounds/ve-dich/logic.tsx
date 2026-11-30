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

/**
 * The engine settles a duel nobody answered when its question clock runs out, and the two
 * flags that read that clock — close the question, end the turn — only refresh on a push
 * a countdown never sends. The console ticks the same clock, so it opens those two
 * presses itself the moment its own countdown reaches zero; the engine still checks.
 */
function withExpiredDuel(f: ConsoleFacts, consoleVeDich: VeDichConsole | null): ConsoleFacts["v"] {
    const caps = f.v.projection.capabilities
    if (!caps) return f.v
    const duelRacing = consoleVeDich?.phase === 2
        && consoleVeDich.assignedToId !== null
        && consoleVeDich.buzzerId === null
        && consoleVeDich.clockStarted === true
    if (!duelRacing) return f.v

    const open = f.v.projection.open[0] ?? null
    if (open?.deadlineAt == null || (f.remaining ?? 0) > 0) return f.v
    if (caps.canEndTurn && caps.canCloseQuestion) return f.v

    return {
        ...f.v,
        projection: {
            ...f.v.projection,
            capabilities: { ...caps, canEndTurn: true, canCloseQuestion: true },
        },
    }
}

function chungCtx(f: ConsoleFacts): VeDichChungCtx {
    const consoleVeDich = veDichConsole(f)
    return {
        ...screenCore(f),
        v: withExpiredDuel(f, consoleVeDich),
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
