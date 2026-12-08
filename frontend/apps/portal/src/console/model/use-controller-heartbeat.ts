import { useEffect, useState } from "react"
import { ApiError } from "@shared/lib/api"
import { postHeartbeat } from "@/lib/live"

const HEARTBEAT_INTERVAL_MS = 30_000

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
                if (!stopped) setRefusal(null)
            } catch (cause) {
                if (stopped) return
                if (!(cause instanceof ApiError) || cause.status !== 409) return
                setRefusal(cause.message)
            }
        }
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
