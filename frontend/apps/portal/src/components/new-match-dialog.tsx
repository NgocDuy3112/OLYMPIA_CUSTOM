import { useState, type ReactNode } from "react"
import { Button } from "@shared/ui/button"
import {
    Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@shared/ui/dialog"
import { Input } from "@shared/ui/input"
import { useCreateMatch, useEnrolled } from "@/lib/tournament"
import type { TournamentDetail } from "@/lib/tournament"

const inOneHour = () => new Date(Date.now() + 60 * 60 * 1000).toISOString()

export function NewMatchDialog({
    tournamentId,
    tournament,
    seats,
    allowedSeats,
    open,
    onOpenChange,
}: {
    tournamentId: string
    tournament: TournamentDetail
    seats: number
    allowedSeats: number[]
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const enrolled = useEnrolled(tournamentId)
    const create = useCreateMatch(tournamentId)

    const stages = tournament.stages ?? []

    const [label, setLabel] = useState("")
    const [stageId, setStageId] = useState(stages[0]?.id ?? "")
    const [seatCount, setSeatCount] = useState(seats)
    const [picked, setPicked] = useState<string[]>(Array.from({ length: seats }, () => ""))

    const players = enrolled.data?.items ?? []
    const chosenPlayers = picked.filter(Boolean)

    const reseat = (count: number) => {
        setSeatCount(count)
        setPicked((current) => Array.from({ length: count }, (_, index) => current[index] ?? ""))
    }

    // Seats are not a condition of creating a match: the desk may hear who plays later and
    // fill them in from the match list. What it may not do is seat the same person twice.
    const emptySeats = seatCount - chosenPlayers.length
    let reason: string | null = null
    if (new Set(chosenPlayers).size !== chosenPlayers.length) reason = "Một thí sinh chỉ ngồi một ghế"
    if (stages.length === 0) reason = "Chọn một giai đoạn"
    if (stageId.length === 0) reason = "Chọn một giai đoạn"
    if (label.trim().length === 0) reason = "Đặt tên cho trận"
    const valid = reason === null

    let seatsHint = `${seatCount} ghế — đủ ${chosenPlayers.length}`
    if (emptySeats > 0) seatsHint = `Còn trống ${emptySeats}/${seatCount} ghế — thêm sau ở danh sách trận`
    if (new Set(chosenPlayers).size !== chosenPlayers.length) seatsHint = "Một thí sinh chỉ ngồi một ghế"

    const reset = () => {
        setLabel("")
        setPicked(Array.from({ length: seats }, () => ""))
    }

    const submit = () => {
        const scheduledAt = inOneHour()
        create.mutate(
            { label: label.trim(), stageId, scheduledAt, playerIds: chosenPlayers },
            { onSuccess: () => { reset(); onOpenChange(false) } }
        )
    }

    let error: typeof create.error = null
    if (create.isError) error = create.error
    const pending = create.isPending
    let createLabel = "Tạo trận"
    if (pending) createLabel = "Đang tạo…"

    let stageSlot: ReactNode = (
        <select
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            value={stageId}
            onChange={(event) => setStageId(event.target.value)}
        >
            {stages.map((stage, index) => (
                <option key={stage.id} value={stage.id}>
                    {index + 1} · {stage.title}
                </option>
            ))}
        </select>
    )
    if (stages.length === 0) {
        stageSlot = (
            <span className="text-sm text-destructive">
                Giải này chưa có giai đoạn nào. Thêm giai đoạn trước — một trận phải thuộc
                một giai đoạn, và thứ tự giai đoạn quyết định thứ hạng của thí sinh.
            </span>
        )
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Trận mới</DialogTitle>
                </DialogHeader>

                <div className="grid gap-4">
                    <label className="flex flex-col gap-2 text-sm">
                        Tên trận
                        <Input
                            value={label}
                            placeholder="Trận 1"
                            onChange={(event) => setLabel(event.target.value)}
                        />
                    </label>

                    <label className="flex flex-col gap-2 text-sm">
                        Giai đoạn
                        {stageSlot}
                    </label>

                    {allowedSeats.length > 1 && (
                        <div className="flex items-center gap-2 text-sm">
                            <span className="text-muted-foreground">Số ghế</span>
                            {allowedSeats.map((count) => {
                                let variant: "default" | "outline" = "outline"
                                if (seatCount === count) variant = "default"
                                return (
                                    <Button
                                        key={count}
                                        type="button"
                                        size="sm"
                                        variant={variant}
                                        onClick={() => reseat(count)}
                                    >
                                        {count}
                                    </Button>
                                )
                            })}
                        </div>
                    )}

                    <div className="grid gap-2">
                        {picked.map((value, seat) => (
                            <select
                                key={seat}
                                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                                value={value}
                                onChange={(event) =>
                                    setPicked((current) =>
                                        current.map((item, index) => {
                                            if (index === seat) return event.target.value
                                            return item
                                        })
                                    )
                                }
                            >
                                <option value="">Ghế {seat + 1} — chọn thí sinh…</option>
                                {players.map((player) => {
                                    let groupText = " · chưa xếp nhóm"
                                    if (player.group) groupText = ` · Nhóm ${player.group}`
                                    return (
                                        <option
                                            key={player.userId}
                                            value={player.userId}
                                            disabled={picked.includes(player.userId) && picked[seat] !== player.userId}
                                        >
                                            {player.displayName}
                                            {groupText}
                                        </option>
                                    )
                                })}
                            </select>
                        ))}
                    </div>

                    <p className="text-xs text-muted-foreground">{seatsHint}</p>

                    {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
                </div>

                <DialogFooter>
                    {reason && (
                        <span className="mr-auto text-xs text-muted-foreground">{reason}</span>
                    )}
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Huỷ</Button>
                    <Button onClick={submit} disabled={!valid || pending}>
                        {createLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
