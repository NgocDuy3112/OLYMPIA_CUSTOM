import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { playSfx, stopSfx } from "@shared/lib/sfx"
import { keepNewestRead } from "@shared/lib/view-version"
import { useSocketStream } from "@shared/lib/ws"
import type { AudienceRead } from "@shared/deck/audience-view"

const staffAudienceKey = (tournamentId: string, matchId: string) =>
    ["staff-audience", tournamentId, matchId] as const

interface AudienceFrame {
    type?: string
    data?: { view?: AudienceRead; name?: string; url?: string; stop?: boolean }
}

/**
 * The LED view, read with a portal session: a second operator watches exactly what the
 * audience is watching (no answers, no controls) while someone else drives the match.
 * Same stream contract as the public spectate feed, so the sfx cues play here too.
 */
export function useStaffAudience(tournamentId: string, matchId: string) {
    const queryClient = useQueryClient()
    const key = staffAudienceKey(tournamentId, matchId)
    const base = `/portal/tournaments/${tournamentId}/matches/${matchId}/live/audience`

    const stream = useSocketStream(
        `${base}/stream`,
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
        queryFn: () => api<AudienceRead>(base),
        structuralSharing: (old, next) =>
            keepNewestRead(old as AudienceRead | undefined, next as AudienceRead),
        refetchInterval: () => (stream.status === "live" ? false : 2_000),
        placeholderData: (previous) => previous,
        retry: false,
        staleTime: 0,
    })
}
