import { useRtcPeerControls, useSelfCam } from "@shared/lib/rtc"
import { PlayerCard, type RailCardData } from "./rail-card-view"
import { railCardState } from "./rail-card"
import type { SeatVerdicts } from "./score-flash"
import type { TurnIconKind } from "./turn-icon"
import type { PlayerView } from "./types"

function turnIconFor(view: PlayerView, id: string): TurnIconKind | undefined {
    const staged = view.stagedPower
    if (staged) {
        if (staged.power === "STAR") {
            if (view.turnPlayerId === id) return "star"
        }
        if (staged.power === "ASSIGN") {
            if (view.turnPlayerId === id) return "swords"
        }
        return undefined
    }
    if (view.me.power === "STAR") {
        if (view.answererId === id) return "star"
    }
    if (view.me.power === "ASSIGN") {
        if (view.answererId === id) return "swords"
        if (view.assignedToId === id) return "swords"
    }
    return undefined
}

export function Rail({ view, myId, currentQid }: {
    view: PlayerView
    myId: string | null
    currentQid?: string | null
}) {
    const selfCam = useSelfCam()
    // Peer devices come from the same source as the console's rail (the room's tracks and
    // the operator's device orders), so a muted seat reads identically on both screens.
    const peerVoice = useRtcPeerControls(selfCam?.room ?? null)

    // The deck grants a verdict per seat through publicVerdicts: a question the seat
    // was graded on appears there, and that is what the card marks.
    const verdictsOf = (userId: string): SeatVerdicts => {
        const map: SeatVerdicts = {}
        for (const row of view.publicVerdicts ?? []) {
            if (row.userId === userId) map[row.questionId] = row.verdict
        }
        return map
    }

    const cardFor = (row: PlayerView["table"][number]): RailCardData => {
        const mine = myId !== null && row.id === myId
        const isSelected = view.selectedPlayerId === row.id
        const keywordSubmitted = mine && view.me.keywordLocked === true
        const activeRun = view.oral?.playerId === row.id
        const buzzed = view.me.buzzer === row.id

        let revealedAnswer: string | null = null
        let revealedMs: number | null = null
        if (view.revealed) {
            const entry = view.revealed.contestants.find((c) => c.userId === row.id)
            if (entry) {
                revealedAnswer = entry.answer
                const keywordQ = view.keyword?.questionId ?? null
                if (currentQid !== keywordQ) revealedMs = entry.answeredMs ?? null
            }
        }

        let answeredMs: number | null = null
        if (currentQid) {
            const answerRow = view.publicVerdicts?.find((r) => r.questionId === currentQid && r.userId === row.id)
            answeredMs = answerRow?.answeredMs ?? null
        }
        if (revealedMs !== null) answeredMs = revealedMs

        let buzzMs: number | null = null
        if (buzzed) {
            const ms = view.me.buzzerMs
            if (ms !== null) {
                if (ms !== undefined) buzzMs = ms
            }
        }

        let selfVideo = null
        if (mine && selfCam?.camOn && selfCam.video) selfVideo = selfCam.video

        return {
            id: row.id,
            name: row.displayName,
            points: row.points,
            verdicts: verdictsOf(row.id),
            state: railCardState({
                buzzing: buzzed,
                submitted: keywordSubmitted,
                // The seat the engine names — the one whose turn it is — wears the same
                // amber edge as the console's, so one colour means one thing on both
                // screens. The deck never grades, so it never wears the green mark.
                active: isSelected || activeRun,
            }),
            mine,
            answer: revealedAnswer,
            answeredMs,
            buzzed,
            buzzMs,
            // Own state from the broadcast itself; a peer's from the room.
            micOn: mine ? selfCam?.micOn : peerVoice.get(row.id)?.isMicOn,
            audioMuted: mine ? selfCam?.deafen : peerVoice.get(row.id)?.isAudioMuted,
            icon: turnIconFor(view, row.id),
            selfVideo,
        }
    }

    return (
        <>
            {view.table.slice(0, 4).map((row) => (
                <PlayerCard key={row.id} card={cardFor(row)} title={myId === row.id ? "Bạn" : undefined} />
            ))}
        </>
    )
}
