import { useCallback } from "react"
import { useRtcPeerTracks, type RtcPeerTracksMap } from "./peers"
import { fetchSpectatorRtcToken, useRtcRoom, type RtcStatus } from "./room"

const NOTHING: RtcPeerTracksMap = new Map()

/**
 * The wall joins the match room the way the desk does, only silent: a spectator token can
 * subscribe but never publish, and the participant is hidden from the players' roster. When
 * `enabled` is false nothing is dialled, so a tournament without LiveKit still paints the
 * stage — the seats simply fall back to initials.
 */
export function useSpectatorPeers(
    tournamentId: string,
    matchId: string,
    enabled: boolean
): { peers: RtcPeerTracksMap; status: RtcStatus } {
    const getToken = useCallback(
        () => fetchSpectatorRtcToken(tournamentId, matchId),
        [tournamentId, matchId]
    )
    const rtc = useRtcRoom({
        enabled: enabled && Boolean(tournamentId && matchId),
        autoSubscribe: true,
        getToken,
        resetKey: `${tournamentId}:${matchId}`,
    })
    const peers = useRtcPeerTracks(rtc.room)
    if (rtc.room === null) return { peers: NOTHING, status: rtc.status }
    return { peers, status: rtc.status }
}
