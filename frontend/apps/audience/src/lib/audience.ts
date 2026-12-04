import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { playSfx, stopSfx } from "@shared/lib/sfx"
import { keepNewestRead } from "@shared/lib/view-version"
import { useSocketStream } from "@shared/lib/ws"
import type { AudienceRead } from "@shared/deck/audience-view"

export { audienceView, useAudienceCtx } from "@shared/deck/audience-view"
export type { AudienceRead } from "@shared/deck/audience-view"

const audienceKey = (tournamentId: string, matchId: string) =>
    ["audience", tournamentId, matchId] as const

/**
 * The 2s poll can land behind the event stream that already moved the view on.
 * Mirror the stream's guard: a read older than the cached version never repaints
 * the LED. A read without a version is kept — it proves nothing.
 *
 * Shared with the deck's REST reads (gameplay/src/lib/live.ts) — one definition of
 * "the newer view wins".
 */
export { keepNewestRead }

interface AudienceFrame {
    type?: string
    data?: { view?: AudienceRead; name?: string; url?: string; stop?: boolean }
}

export function useAudienceLive(tournamentId: string, matchId: string) {
    const queryClient = useQueryClient()
    const key = audienceKey(tournamentId, matchId)

    const stream = useSocketStream(
        `/spectate/tournaments/${tournamentId}/matches/${matchId}/live/stream`,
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
            api<AudienceRead>(`/spectate/tournaments/${tournamentId}/matches/${matchId}/live`),
        structuralSharing: (old, next) =>
            keepNewestRead(old as AudienceRead | undefined, next as AudienceRead),
        refetchInterval: () => (stream.status === "live" ? false : 2_000),
        placeholderData: (previous) => previous,
        retry: false,
        staleTime: 0,
    })
}
