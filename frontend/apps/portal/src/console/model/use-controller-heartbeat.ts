import { useEffect, useState } from "react"
import { ApiError } from "@shared/lib/api"
import { postHeartbeat } from "@/lib/live"

const HEARTBEAT_INTERVAL_MS = 30_000

/**
 * Renews the controller lease while this console holds the match. A viewer keeps it off:
 * its 409 ("match is controlled by …") is not an error to show, it is the banner's job.
 */
export function useControllerHeartbeat(
    tournamentId: string,
    matchId: string,
    enabled = true
): string | null {
    const [refusal, setRefusal] = useState<string | null>(null)

    useEffect(() => {
        if (!enabled) return
        let stopped = false
        const beat = async () => {
            try {
                await postHeartbeat(tournamentId, matchId)
                // A later success means we hold the match again (the console's
                // own claim landed, or a takeover went through) — drop the refusal.
                if (!stopped) setRefusal(null)
            } catch (cause) {
                if (stopped) return
                if (!(cause instanceof ApiError) || cause.status !== 409) return
                // Keep polling: the holder may stale out or be taken over from
                // under us, and the next successful beat clears the banner.
                setRefusal(cause.message)
            }
        }
        // No beat on mount: the console claims control in its own effect, and a
        // heartbeat fired before that claim answers 409 for a match nobody holds
        // yet — a false refusal that used to stick forever. First beat: one
        // interval later, by which the claim has landed.
        const timer = setInterval(() => {
            void beat()
        }, HEARTBEAT_INTERVAL_MS)
        return () => {
            stopped = true
            clearInterval(timer)
        }
    }, [tournamentId, matchId, enabled])

    if (!enabled) return null
    return refusal
}
