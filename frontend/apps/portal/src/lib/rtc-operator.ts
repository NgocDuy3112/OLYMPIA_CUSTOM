import { api } from "@shared/lib/api"
import type { RtcToken } from "@shared/lib/rtc"

export function fetchOperatorRtcToken(tournamentId: string, matchId: string): Promise<RtcToken> {
    return api<RtcToken>(
        `/portal/tournaments/${tournamentId}/matches/${matchId}/rtc/token`,
        { method: "POST" }
    )
}
