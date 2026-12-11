import { PlayerStage, QuestionCard, Rail, Timer } from "../player-deck"
import { useCountdown } from "@shared/lib/clock"
import type { PlayerView, RoundFacts } from "../types"
import type { TieBreakView } from "@shared/wire/tiebreak"

/**
 * The desk's câu hỏi phụ screen without its six buttons. The tie-break document already rides
 * on the live projection, so the rail is the ordinary one: seats, scores and the buzzer taken
 * from the same facts the round screens use.
 */
export function TieBreakAOCPlayer({ view }: { view: PlayerView }) {
    const tiebreak = view.tiebreak as TieBreakView
    const remaining = useCountdown(tiebreak.deadlineAt, { sync: () => {}, skew: () => 0 })
    const facts: RoundFacts = {
        buzzerId: tiebreak.window.buzzer ?? null,
        buzzerMs: tiebreak.window.buzzerMs ?? null,
        players: tiebreak.players.map((player) => ({
            id: player.id,
            keywordLocked: false,
            eliminated: player.eliminated,
        })),
    }
    const railView: PlayerView = {
        ...view,
        table: tiebreak.players.map((player) => ({
            id: player.id,
            displayName: player.displayName,
            points: player.points,
            rank: player.rank,
        })),
        selectedPlayerId: null,
        oral: null,
        revealed: undefined,
        publicVerdicts: [],
        facts,
    }
    let timerRemaining: number | null = null
    if (tiebreak.deadlineAt) timerRemaining = remaining

    return (
        <PlayerStage rail={<Rail view={railView} myId={null} />}>
            <QuestionCard
                round="Câu hỏi phụ"
                right={<Timer remaining={timerRemaining} />}
                question={tiebreak.question?.questionText ?? null}
                media={tiebreak.question?.media ?? null}
            />
        </PlayerStage>
    )
}
