import type { RemoteVideoTrack } from "livekit-client"
import { PlayerCard, type RailCardData } from "@shared/deck/rail-card-view"
import { railCardState } from "@shared/deck/rail-card"
import type { SeatVerdicts } from "@shared/deck/score-flash"

export interface CardData {
    id: string
    name: string
    points: number
    /** The verdicts the console holds for the seat, keyed by question id. The card
     *  marks a question when a verdict appears here, and at no other time. */
    verdicts?: SeatVerdicts
    answer?: string
    answeredMs?: number | null
    /** The seat pressed the bell — the card draws the bell on its own, no text. */
    buzzed?: boolean
    buzzMs?: number | null
    value?: string
    /** The presses the console holds for this seat, keyed by question — the card
     *  plays their mark the moment they land. */
    heldVerdicts?: SeatVerdicts
    badge?: { text: string; tone: "primary" | "amber" | "emerald" }
    icon?: "star" | "swords"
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
    const keywordSubmitted = c.badge?.text === "TỪ KHOÁ"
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
        videoHidden: c.videoHidden,
        onToggleAudio: c.onToggleAudio,
        onToggleVideo: c.onToggleVideo,
        onToggleMic: c.onToggleMic,
    }
}

export function Rail({ cards, onSelect, onScoreClick, selectHint }: {
    cards: CardData[]
    onSelect?: (id: string) => void
    onScoreClick?: (id: string) => void
    selectHint?: boolean
}) {
    let hintTitle: string | undefined = undefined
    if (selectHint) hintTitle = "Bấm thẻ để chỉ định thí sinh"
    return (
        <>
            {cards.map((c) => (
                <PlayerCard
                    key={c.id}
                    card={toCard(c)}
                    onSelect={onSelect}
                    onScoreClick={onScoreClick}
                    selectHint={selectHint}
                    title={hintTitle}
                />
            ))}
        </>
    )
}
