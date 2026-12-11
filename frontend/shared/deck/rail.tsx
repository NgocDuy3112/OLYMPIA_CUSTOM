import { useRtcPeerControls, useRtcPeerTracks, useSelfCam, useSpectatorRoomRef } from "@shared/lib/rtc"
import { PlayerCard, type RailCardData } from "./rail-card-view"
import { railCardState } from "./rail-card"
import type { SeatVerdicts } from "./score-flash"
import type { TurnIconKind } from "./turn-icon"
import type { RemoteVideoTrack } from "livekit-client"
import type { PlayerView } from "./types"

function turnIconFor(view: PlayerView, id: string): TurnIconKind | undefined {
    const staged = view.stagedPower
    if (staged) {
        if (staged.power === "STAR" && view.turnPlayerId === id) return "star"
        return undefined
    }
    const power = view.facts?.power ?? view.me.power
    const answerer = view.facts?.answererId ?? view.answererId
    if (power === "STAR" && answerer === id) return "star"
    return undefined
}

export function Rail({ view, myId, currentQid }: {
    view: PlayerView
    myId: string | null
    currentQid?: string | null
}) {
    const selfCam = useSelfCam()
    const spectatorRoom = useSpectatorRoomRef()
    const room = selfCam?.room ?? spectatorRoom
    const peerVoice = useRtcPeerControls(room)
    const peerTracks = useRtcPeerTracks(room)
    const watching = room !== null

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
        const seatFacts = view.facts?.players?.find((p) => p.id === row.id)
        const keywordSubmitted = seatFacts?.keywordLocked ?? (mine && view.me.keywordLocked === true)
        const activeRun = view.oral?.playerId === row.id
        const buzzed = (view.facts?.buzzerId ?? view.me.buzzer) === row.id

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
            const ms = view.facts?.buzzerMs ?? view.me.buzzerMs
            if (ms !== null) {
                if (ms !== undefined) buzzMs = ms
            }
        }

        let selfVideo = null
        if (mine && selfCam?.camOn && selfCam.video) selfVideo = selfCam.video
        let video: RemoteVideoTrack | null = null
        if (watching) video = peerTracks.get(row.id)?.video ?? null

        const voice = view.voice?.[row.id]
        let micOn = mine ? selfCam?.micOn : peerVoice.get(row.id)?.isMicOn
        let audioMuted = mine ? selfCam?.deafen : peerVoice.get(row.id)?.isAudioMuted
        if (voice) {
            micOn = voice.micOn
            audioMuted = voice.deafen
        }

        let badge: RailCardData["badge"] = undefined
        if (view.roundId === "giai-ma" && keywordSubmitted) badge = { text: "Đã nộp", tone: "primary" }

        return {
            id: row.id,
            name: row.displayName,
            points: row.points,
            badge,
            verdicts: verdictsOf(row.id),
            state: railCardState({
                locked: seatFacts?.eliminated === true,
                buzzing: buzzed,
                submitted: keywordSubmitted,
                active: isSelected || activeRun,
            }),
            mine,
            answer: revealedAnswer,
            answeredMs,
            buzzed,
            buzzMs,
            micOn,
            audioMuted,
            icon: turnIconFor(view, row.id),
            video,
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
