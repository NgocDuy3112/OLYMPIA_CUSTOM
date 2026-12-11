import { createContext, useCallback, useContext } from "react"
import type { Room } from "livekit-client"
import { fetchSpectatorRtcToken, useRtcRoom } from "./room"

export const SpectatorRoomContext = createContext<Room | null>(null)

export function useSpectatorRoomRef(): Room | null {
    return useContext(SpectatorRoomContext)
}

/**
 * The wall joins the match room the way the desk does, only silent: a spectator token can
 * subscribe but never publish, and the participant is hidden from the players' roster. It is
 * dialled once for the whole screen — lobby and stage — so the seats keep their camera feed
 * when a round starts instead of reconnecting mid-match.
 */
export function useSpectatorRoom(tournamentId: string, matchId: string, enabled: boolean): Room | null {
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
    return rtc.room
}
