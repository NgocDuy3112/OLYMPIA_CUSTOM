import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "./api"
import { playSfx, stopSfx } from "./sfx"
import { keepNewestRead } from "./view-version"
import { useSocketStream } from "./ws"
import type { AudienceRead } from "@shared/deck/audience-view"
import type { LobbyData } from "@shared/deck/types"

const audienceKey = (tournamentId: string, matchId: string) =>
    ["audience", tournamentId, matchId] as const

export { keepNewestRead }

interface AudienceFrame {
    type?: string
    data?: { view?: AudienceRead; name?: string; url?: string; stop?: boolean }
}

export function useAudienceLive(tournamentId: string, matchId: string) {
    const queryClient = useQueryClient()
    const key = audienceKey(tournamentId, matchId)

    const stream = useSocketStream(
        `/api/spectate/tournaments/${tournamentId}/matches/${matchId}/live/stream`,
        Boolean(tournamentId && matchId),
        (message) => {
            const frame = message as AudienceFrame | null
            if (!frame || typeof frame !== "object") return

            if (frame.type === "sfx") {
                if (frame.data?.stop === true) stopSfx()
                else if (frame.data?.url) playSfx(frame.data.url)
                return
            }

            if (frame.type === "console" && frame.data?.view) {
                const next = frame.data.view
                queryClient.setQueryData<AudienceRead>(key, (old) => keepNewestRead(old, next))
            }
        }
    )

    return useQuery({
        queryKey: key,
        queryFn: () =>
            api<AudienceRead>(`/api/spectate/tournaments/${tournamentId}/matches/${matchId}/live`),
        structuralSharing: (old, next) =>
            keepNewestRead(old as AudienceRead | undefined, next as AudienceRead),
        refetchInterval: () => (stream.status === "live" ? false : 2_000),
        placeholderData: (previous) => previous,
        retry: false,
        staleTime: 0,
    })
}

const lobbyKey = (tournamentId: string, matchId: string) =>
    ["audience-lobby", tournamentId, matchId] as const

/**
 * The same lobby document the desk reads, minus the desk's facts, so the wall paints the
 * lineup, the round list and the seat cameras the operator is looking at.
 */
export function useAudienceLobby(tournamentId: string, matchId: string, enabled: boolean) {
    return useQuery({
        queryKey: lobbyKey(tournamentId, matchId),
        queryFn: () =>
            api<LobbyData>(`/api/spectate/tournaments/${tournamentId}/matches/${matchId}/lobby`),
        enabled: enabled && Boolean(tournamentId && matchId),
        refetchInterval: 5_000,
        retry: false,
        staleTime: 0,
    })
}
