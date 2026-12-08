export type RailCardState = "waiting" | "wrong" | "buzzing" | "picked" | "active" | "submitted"

const STATE: Record<RailCardState, string> = {
    wrong: "bg-[#101116] text-muted-foreground ring-1 ring-white/10",
    buzzing: "bg-[#3a4150] text-white ring-4 ring-white shadow-[0_0_0_6px] shadow-white/40",
    picked: "bg-[#23322c] text-white ring-2 ring-(--success) shadow-[0_0_0_5px_color-mix(in_oklab,var(--success)_30%,transparent)]",
    active: "bg-[#2b261d] text-white ring-2 ring-(--warning)/80 shadow-[inset_3px_0_0_0_var(--warning)]",
    submitted: "bg-[#232a38] text-white ring-2 ring-(--info) shadow-[0_0_0_5px_color-mix(in_oklab,var(--info)_25%,transparent)]",
    waiting: "bg-[#16181e] ring-1 ring-white/10",
}

const SCORE: Record<RailCardState, string> = {
    wrong: "text-muted-foreground",
    buzzing: "text-white",
    picked: "text-(--success)",
    active: "text-(--warning)",
    submitted: "text-white",
    waiting: "text-foreground",
}

export function railCardState(input: {
    locked?: boolean
    buzzing?: boolean
    picked?: boolean
    active?: boolean
    submitted?: boolean
}): RailCardState {
    if (input.locked) return "wrong"
    if (input.buzzing) return "buzzing"
    if (input.picked) return "picked"
    if (input.submitted) return "submitted"
    if (input.active) return "active"
    return "waiting"
}

export function railCardClass(state: RailCardState): string {
    return "transition " + STATE[state]
}

export function railScoreClass(state: RailCardState): string {
    return SCORE[state]
}

export function railSelfRingClass(mine: boolean): string {
    if (!mine) return ""
    return "ring-2 ring-sky-500"
}
