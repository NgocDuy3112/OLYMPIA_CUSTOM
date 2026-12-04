import type { ReactNode } from "react"
import { useNavigate } from "react-router-dom"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@shared/ui/dialog"
import { useMyMatches, type MyMatch } from "@shared/session"
import { openGameplayMatch } from "@shared/results/links"

interface EnterMatchDialogProps {
    open: boolean
    onClose: () => void
}

/**
 * The player's way in: the seats the operator gave them. No room code — a seat is
 * assigned, not typed, so there is nothing to guess.
 */
export function EnterMatchDialog({ open, onClose }: EnterMatchDialogProps) {
    const navigate = useNavigate()
    const myMatches = useMyMatches({ enabled: open })

    const seats = myMatches.data?.items ?? []

    const goToMatch = (match: MyMatch) => {
        onClose()
        openGameplayMatch(navigate, match.tournamentId, match.matchId)
    }

    let seatsSlot: ReactNode = null
    if (myMatches.isPending) {
        seatsSlot = (
            <p role="status" className="text-sm text-muted-foreground">
                Đang tải ghế của bạn…
            </p>
        )
    } else if (seats.length > 0) {
        seatsSlot = (
            <div className="grid gap-1.5">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Ghế của bạn
                </span>
                {seats.map((match) => {
                    let statusText = "sắp diễn ra"
                    if (match.status === "LIVE") statusText = "đang diễn ra"
                    return (
                        <button
                            key={match.matchId}
                            type="button"
                            onClick={() => goToMatch(match)}
                            className="flex w-full flex-col rounded-lg border px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <span className="text-sm font-medium">{match.tournamentName}</span>
                            <span className="text-xs text-muted-foreground">
                                {match.label} · {statusText}
                            </span>
                        </button>
                    )
                })}
            </div>
        )
    }
    if (myMatches.isError) {
        seatsSlot = (
            <p role="status" className="text-sm text-muted-foreground">
                Không đọc được danh sách trận — thử lại.
            </p>
        )
    } else if (!myMatches.isPending && seats.length === 0) {
        seatsSlot = (
            <p className="text-sm text-muted-foreground">
                Bạn chưa có ghế nào trong giải — ban điều hành sẽ xếp bạn vào trận.
            </p>
        )
    }

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Vào trận</DialogTitle>
                </DialogHeader>

                <div className="grid gap-3">{seatsSlot}</div>
            </DialogContent>
        </Dialog>
    )
}
