import type { StripItem } from "@shared/deck/stage"
import { COPY } from "@shared/deck/copy"

export function verdictActions({ onVerdict }: {
    onVerdict: (correct: boolean) => void
}): StripItem[] {
    return [
        { label: COPY.correct, onClick: () => onVerdict(true) },
        { label: COPY.wrong, onClick: () => onVerdict(false) },
    ]
}

export function backToLobbyAction(onClick: () => void): StripItem {
    return { label: COPY.backToLobby, onClick }
}
