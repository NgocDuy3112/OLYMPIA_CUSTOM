import { useAudienceLobby } from "@shared/lib/audience-live"
import { useRtcPeerTracks, useSpectatorRoomRef } from "@shared/lib/rtc"
import { Lobby } from "./lobby"
import { Gate } from "./primitives"
import { railCardClass } from "./rail-card"
import type { LobbyData, PlayerScoreRow } from "./types"

export function LineUp({ table }: { table: PlayerScoreRow[] }) {
    if (table.length === 0) return null
    return (
        <ul className="grid w-full grid-cols-2 gap-[1.1cqw] pt-[0.5cqw]">
            {table.map((row) => (
                <li
                    key={row.id}
                    className={`flex items-center gap-[1cqw] rounded-xl px-[1.3cqw] py-[0.9cqw] ${railCardClass("waiting")}`}
                >
                    <span className="font-display text-sm font-bold tabular-nums text-muted-foreground">
                        {row.rank}
                    </span>
                    <span className="truncate font-display text-lg font-bold text-foreground">
                        {row.displayName}
                    </span>
                </li>
            ))}
        </ul>
    )
}

/**
 * The wall's pre-match screen is the desk's lobby with the buttons taken off: the same
 * document, the same component, seat cameras included. It joins the match room with a
 * spectator token so the cameras come through, and falls back to the lineup the live feed
 * already carried while that document is still loading or unreachable.
 */
export function AudienceLobby({ tournamentId, matchId, table }: {
    tournamentId: string
    matchId: string
    table: PlayerScoreRow[]
}) {
    const lobby = useAudienceLobby(tournamentId, matchId, true)
    const peers = useRtcPeerTracks(useSpectatorRoomRef())

    if (!lobby.data) {
        return (
            <Gate title="Chờ lên sân khấu" body="Vòng thi chưa bắt đầu — màn hình tự cập nhật.">
                <LineUp table={table} />
            </Gate>
        )
    }

    const data: LobbyData = {
        ...lobby.data,
        table: lobby.data.table.map((seat) => ({ ...seat, video: peers.get(seat.id)?.video ?? null })),
    }
    return <Lobby data={data} />
}
