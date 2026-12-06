import { useState } from "react"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import type { ContestantRow, MatchSeat, MatchSummary } from "@/lib/tournament"
import { useSetMatchSeats } from "@/lib/tournament"

/**
 * Seats the desk could not name when the match was made: a match may be created empty and
 * filled here, as long as it has not started (the server refuses competition edits after).
 */
export function AddSeatDialog({
    tournamentId,
    match,
    enrolled,
    maxSeats,
    onClose,
}: {
    tournamentId: string
    match: MatchSummary
    enrolled: ContestantRow[]
    maxSeats: number
    onClose: () => void
}) {
    const save = useSetMatchSeats(tournamentId)
    const [userId, setUserId] = useState("")

    const seated = new Set(match.players.map((seat) => seat.userId))
    const free = enrolled.filter((player) => !seated.has(player.userId))
    const full = match.players.length >= maxSeats
    const seatNumber = match.players.length + 1

    let reason: string | null = null
    if (full) reason = `Trận đã đủ ${maxSeats} ghế`
    else if (free.length === 0) reason = "Mọi thí sinh đã ghi danh đều đã có ghế"
    else if (userId === "") reason = "Chọn một thí sinh"
    const valid = reason === null

    const submit = () => {
        if (userId === "") return
        const seats: MatchSeat[] = [
            ...match.players,
            { kind: "user", userId, seed: seatNumber },
        ]
        save.mutate({ matchId: match.id, seats }, { onSuccess: onClose })
    }

    let confirmLabel = "Thêm ghế"
    if (save.isPending) confirmLabel = "Đang thêm…"

    return (
        <Dialog open onOpenChange={(next) => { if (!next && !save.isPending) onClose() }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Thêm thí sinh vào trận</DialogTitle>
                    <DialogDescription>
                        {match.label} — ghế {seatNumber}/{maxSeats}. Chỉ thêm được khi trận chưa bắt đầu.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-2">
                    <select
                        className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                        value={userId}
                        onChange={(event) => setUserId(event.target.value)}
                        disabled={full || free.length === 0 || save.isPending}
                        aria-label="Thí sinh"
                    >
                        <option value="">Chọn thí sinh…</option>
                        {free.map((player) => (
                            <option key={player.userId} value={player.userId}>
                                {player.displayName}
                                {player.group ? ` · Nhóm ${player.group}` : ""}
                            </option>
                        ))}
                    </select>
                    {reason && <p className="text-xs text-muted-foreground">{reason}</p>}
                    {save.isError && (
                        <p role="alert" className="text-sm text-destructive">{save.error.message}</p>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={save.isPending}>Huỷ</Button>
                    <Button onClick={submit} disabled={!valid || save.isPending}>{confirmLabel}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
