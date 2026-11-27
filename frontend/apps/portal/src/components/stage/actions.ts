import type { StripItem } from "@shared/deck/stage"
import { COPY } from "@shared/deck/copy"

export function verdictActions({ onVerdict }: {
    canVerdict: boolean
    onVerdict: (correct: boolean) => void
}): StripItem[] {
    // Both verdicts are always on the strip and always pressable: what is left to
    // grade is the console's target, not the label. A press with nobody picked is
    // the handler's no-op, not a dead button the operator has to guess about.
    return [
        { label: COPY.correct, onClick: () => onVerdict(true) },
        { label: COPY.wrong, onClick: () => onVerdict(false) },
    ]
}

export function backToLobbyAction(onClick: () => void): StripItem {
    return { label: COPY.backToLobby, onClick }
}
