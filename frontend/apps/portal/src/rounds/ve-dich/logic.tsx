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
 * The engine withholds `canResolve` until an assigned race has settled, and a race
 * clock running out pushes no view: the flag the console already holds would stay
 * false for the rest of the turn. The countdown this console ticks is the same
 * clock, so the turn is settled here instead of waiting for a push. Every other
 * reason to withhold the resolve (an oral window still open) is left untouched.
 */
function withSettledRace(f: ConsoleFacts, consoleVeDich: VeDichConsole | null): ConsoleFacts["v"] {
    const caps = f.v.projection.capabilities
    const racing = consoleVeDich?.phase === 2
        && consoleVeDich.assignedToId !== null
        && consoleVeDich.buzzerId === null
        && consoleVeDich.clockStarted
    if (!caps || caps.canResolve || !racing) return f.v

    const open = f.v.projection.open[0] ?? null
    if (open?.deadlineAt == null || (f.remaining ?? 0) > 0) return f.v

    return {
        ...f.v,
        projection: { ...f.v.projection, capabilities: { ...caps, canResolve: true } },
    }
}

function chungCtx(f: ConsoleFacts): VeDichChungCtx {
    const consoleVeDich = veDichConsole(f)
    return {
        ...screenCore(f),
        v: withSettledRace(f, consoleVeDich),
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
    if (facts.phase === 1) return { kind: "ve-dich.closeQuestion" }

    // Nothing forces an answer before the turn can end: a seat that never answered
    // (or answered without a row the console can see) resolves as wrong, which is
    // the verdict the round records for it anyway.
    const action = {
        kind: "ve-dich.resolve" as const,
        answerer: facts.answererVerdict === "CORRECT",
    }
    if (facts.buzzerId === null) return action
    return { ...action, buzzer: facts.buzzerVerdict === "CORRECT" }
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
