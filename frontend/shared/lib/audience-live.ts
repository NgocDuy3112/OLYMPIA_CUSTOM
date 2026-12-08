import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "./api"
import { playSfx, stopSfx } from "./sfx"
import { keepNewestRead } from "./view-version"
import { useSocketStream } from "./ws"
import type { AudienceRead } from "@shared/deck/audience-view"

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

/**
 * The public LED feed: the spectate read plus its stream, with the sfx cues the
 * audience screen plays. Public tournaments only — the backend 404s the rest.
 *
 * The feed sits under /api on purpose: that is the one prefix every edge proxy forwards.
 * The gameplay host — where the operator's "Theo dõi" opens the LED — has no rule for a
 * bare /spectate and would answer with the SPA shell: a 200 that parses as nothing.
 */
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
