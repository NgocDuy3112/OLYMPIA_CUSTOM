export type RailCardState = "waiting" | "wrong" | "buzzing" | "picked" | "active" | "submitted"

/**
 * The card's own palette, one meaning per colour — the three seats a turn can hold used
 * to share one white ring, which left the operator guessing which is which:
 *
 * - `active`  — this seat is **in the turn** (the answerer, or the side a duel was handed
 *   to). A warm amber edge, quiet enough to sit there for the whole question.
 * - `picked`  — the operator **ticked this seat to grade**. A green ring with a green
 *   halo: the press is aimed here.
 * - `buzzing` — the seat just **pressed the bell**. White stays the loudest, because it is
 *   the moment the round waits on.
 * - `submitted` — a keyword was handed in: blue, colder than a buzz.
 */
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
    // The score wears the same hue as the card's edge: amber while it is this seat's
    // turn, green once the operator has marked it, white on the buzz.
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
