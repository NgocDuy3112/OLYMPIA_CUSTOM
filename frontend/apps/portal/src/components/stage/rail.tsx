import type { RemoteVideoTrack } from "livekit-client"
import { PlayerCard, type RailCardData } from "@shared/deck/rail-card-view"
import { railCardState } from "@shared/deck/rail-card"
import type { SeatVerdicts } from "@shared/deck/score-flash"

export interface CardData {
    id: string
    name: string
    points: number
    verdicts?: SeatVerdicts
    answer?: string
    answeredMs?: number | null
    buzzed?: boolean
    buzzMs?: number | null
    value?: string
    heldVerdicts?: SeatVerdicts
    badge?: { text: string; tone: "primary" | "amber" | "emerald" }
    keywordSubmitted?: boolean
    icon?: "star"
    ring?: "selected" | "active"
    dimmed?: boolean
    video?: RemoteVideoTrack | null
    buzzing?: boolean
    micOn?: boolean
    audioMuted?: boolean
    videoHidden?: boolean
    onToggleAudio?: () => void
    onToggleVideo?: () => void
    onToggleMic?: () => void
}

function toCard(c: CardData): RailCardData {
    const keywordSubmitted = c.keywordSubmitted === true
    return {
        id: c.id,
        name: c.name,
        points: c.points,
        verdicts: c.verdicts,
        state: railCardState({
            locked: c.dimmed === true,
            buzzing: c.buzzing === true,
            picked: c.ring === "selected",
            active: c.ring === "active",
            submitted: keywordSubmitted,
        }),
        answer: c.answer ?? null,
        answeredMs: c.answeredMs ?? null,
        buzzed: c.buzzed,
        buzzMs: c.buzzMs,
        heldVerdicts: c.heldVerdicts,
        value: c.value,
        badge: c.badge,
        icon: c.icon,
        video: c.video ?? null,
        micOn: c.micOn,
        audioMuted: c.audioMuted,
    }
}

export function Rail({ cards, onSelect, onScoreClick }: {
    cards: CardData[]
    onSelect?: (id: string) => void
    onScoreClick?: (id: string) => void
}) {
    return (
        <>
            {cards.map((c) => (
                <PlayerCard
                    key={c.id}
                    card={toCard(c)}
                    onSelect={onSelect}
                    onScoreClick={onScoreClick}
                />
            ))}
        </>
    )
}
