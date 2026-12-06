import { useState } from "react"
import { Plus, X } from "lucide-react"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import { Input } from "@shared/ui/input"
import type { ContestantRow, MatchSeat, MatchSummary } from "@/lib/tournament"
import { useUpdateMatch } from "@/lib/tournament"

/**
 * One place for the two things a match owns before anyone plays it: its name, and who sits
 * in it. The server freezes both at LIVE, so the button that opens this is only offered
 * while the match is still UPCOMING.
 */
export function EditMatchDialog({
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
    const save = useUpdateMatch(tournamentId)
    const [label, setLabel] = useState(match.label)
    const [seats, setSeats] = useState<string[]>(match.players.map((seat) => seat.userId))

    const nameOf = (userId: string) =>
        enrolled.find((player) => player.userId === userId)?.displayName ?? userId

    const setSeat = (index: number, userId: string) =>
        setSeats((current) => current.map((item, at) => (at === index ? userId : item)))

    const removeSeat = (index: number) =>
        setSeats((current) => current.filter((_, at) => at !== index))

    const addSeat = () => setSeats((current) => [...current, ""])

    const filled = seats.filter((userId) => userId !== "")
    const chosen = new Set(filled)

    let reason: string | null = null
    if (label.trim().length === 0) reason = "Đặt tên cho trận"
    else if (chosen.size !== filled.length) reason = "Một thí sinh chỉ ngồi một ghế"
    else if (seats.length > maxSeats) reason = `Trận tối đa ${maxSeats} ghế`
    const valid = reason === null

    const submit = () => {
        const players: MatchSeat[] = filled.map((userId, index) => ({
            kind: "user",
            userId,
            seed: index + 1,
        }))
        save.mutate(
            { matchId: match.id, label: label.trim(), seats: players },
            { onSuccess: onClose },
        )
    }

    let confirmLabel = "Lưu"
    if (save.isPending) confirmLabel = "Đang lưu…"

    return (
        <Dialog open onOpenChange={(next) => { if (!next && !save.isPending) onClose() }}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Chỉnh sửa trận</DialogTitle>
                    <DialogDescription>
                        Tên trận và đội hình. Chỉ sửa được khi trận chưa bắt đầu — sang LIVE là
                        cả hai đều khoá lại.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-4">
                    <label className="flex flex-col gap-2 text-sm">
                        Tên trận
                        <Input
                            value={label}
                            onChange={(event) => setLabel(event.target.value)}
                            placeholder="Trận 1"
                            aria-label="Tên trận"
                        />
                    </label>

                    <div className="grid gap-2">
                        <span className="text-sm">
                            Đội hình{" "}
                            <span className="text-muted-foreground">
                                {filled.length}/{maxSeats} ghế
                            </span>
                        </span>

                        {seats.map((userId, index) => (
                            <div key={index} className="flex items-center gap-2">
                                <select
                                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                                    value={userId}
                                    onChange={(event) => setSeat(index, event.target.value)}
                                    aria-label={`Ghế ${index + 1}`}
                                >
                                    <option value="">Ghế {index + 1} — trống</option>
                                    {enrolled.map((player) => (
                                        <option
                                            key={player.userId}
                                            value={player.userId}
                                            disabled={chosen.has(player.userId) && userId !== player.userId}
                                        >
                                            {player.displayName}
                                            {player.group ? ` · Nhóm ${player.group}` : ""}
                                        </option>
                                    ))}
                                </select>
                                <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="ghost"
                                    aria-label={`Bỏ ghế ${index + 1}`}
                                    title={
                                        userId === ""
                                            ? "Bỏ ghế trống"
                                            : `Bỏ ghế của ${nameOf(userId)}`
                                    }
                                    onClick={() => removeSeat(index)}
                                >
                                    <X className="size-3.5" aria-hidden />
                                </Button>
                            </div>
                        ))}

                        {seats.length < maxSeats && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="w-fit"
                                onClick={addSeat}
                            >
                                <Plus className="size-3.5" aria-hidden /> Thêm ghế
                            </Button>
                        )}
                    </div>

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
