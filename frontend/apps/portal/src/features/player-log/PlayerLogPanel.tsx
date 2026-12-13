import { useMemo, useState, type ReactNode } from "react"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import { useEnrolled } from "@/lib/tournament"
import { usePlayerLog } from "./use-player-log"
import {
    KIND_LABEL,
    draftChanged,
    labelOf,
    textOf,
    timeOf,
    visibilityOf,
    type PlayerLogRow,
} from "./model"

export interface LogSeat {
    id: string
    name?: string
}

function Row({ row, previous, seatName }: {
    row: PlayerLogRow
    previous: PlayerLogRow | null
    seatName: string
}) {
    const time = timeOf(row.at)
    const kind = KIND_LABEL[row.kind] ?? row.kind

    if (row.kind === "draft") {
        const changed = draftChanged(previous, row)
        const text = textOf(row)
        return (
            <li className="flex items-baseline gap-2 py-0.5 text-sm">
                <span className="w-16 shrink-0 tabular-nums text-muted-foreground">{time}</span>
                <span className="w-24 shrink-0 truncate text-muted-foreground">{seatName}</span>
                <span className="w-20 shrink-0 text-xs uppercase tracking-wide text-muted-foreground">
                    {kind}
                </span>
                <span className={changed ? "min-w-0 break-all text-foreground" : "min-w-0 break-all text-muted-foreground/60"}>
                    {text === "" ? <i>(trống)</i> : text}
                </span>
            </li>
        )
    }

    let detail: string | null = null
    if (row.kind === "click" || row.kind === "submit") detail = labelOf(row)
    if (row.kind === "visibility") detail = visibilityOf(row)

    return (
        <li className="flex items-baseline gap-2 py-0.5 text-sm">
            <span className="w-16 shrink-0 tabular-nums text-muted-foreground">{time}</span>
            <span className="w-24 shrink-0 truncate text-muted-foreground">{seatName}</span>
            <span className="w-20 shrink-0 text-xs uppercase tracking-wide text-muted-foreground">{kind}</span>
            <span className="min-w-0 text-foreground">{detail ?? ""}</span>
        </li>
    )
}

export function PlayerLogPanel({ tournamentId, matchId, seats, live }: {
    tournamentId: string
    matchId: string
    seats: LogSeat[]
    live: boolean
}) {
    const [seatId, setSeatId] = useState<string>("")
    const log = usePlayerLog(tournamentId, matchId, { userId: seatId || null, limit: 500 }, live)
    const rows = useMemo(() => log.data?.items ?? [], [log.data])
    const enrolled = useEnrolled(tournamentId)

    const names = new Map<string, string>()
    for (const row of enrolled.data?.items ?? []) names.set(row.userId, row.displayName)
    for (const seat of seats) {
        if (seat.name) names.set(seat.id, seat.name)
    }
    const previousOf = (index: number): PlayerLogRow | null => {
        if (index === 0) return null
        return rows[index - 1]
    }

    let body: ReactNode
    if (log.isPending) {
        body = <p className="p-4 text-sm text-muted-foreground">Đang tải nhật ký…</p>
    } else if (log.isError) {
        body = <p role="alert" className="p-4 text-sm text-destructive">{log.error.message}</p>
    } else if (rows.length === 0) {
        body = (
            <p className="p-4 text-sm text-muted-foreground">
                Chưa có hoạt động nào được ghi cho {seatId ? "thí sinh này" : "trận này"}.
            </p>
        )
    } else {
        body = (
            <ol className="max-h-[60vh] overflow-y-auto px-2 py-2">
                {rows.map((row, index) => (
                    <Row
                        key={row.seq}
                        row={row}
                        previous={previousOf(index)}
                        seatName={names.get(row.userId) ?? row.userId}
                    />
                ))}
            </ol>
        )
    }

    return (
        <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">Nhật ký thí sinh</span>
                <Badge variant="outline">{rows.length} dòng</Badge>
                {live && <Badge variant="destructive">đang cập nhật</Badge>}
                <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto"
                    onClick={() => void log.refetch()}
                    disabled={log.isFetching}
                >
                    Tải lại
                </Button>
            </div>

            <label className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Thí sinh</span>
                <select
                    className="rounded-md border bg-background px-2 py-1 text-sm"
                    value={seatId}
                    onChange={(event) => setSeatId(event.target.value)}
                    aria-label="Lọc theo thí sinh"
                >
                    <option value="">Tất cả</option>
                    {seats.map((seat) => (
                        <option key={seat.id} value={seat.id}>{names.get(seat.id) ?? seat.id}</option>
                    ))}
                </select>
            </label>

            {body}
        </div>
    )
}
