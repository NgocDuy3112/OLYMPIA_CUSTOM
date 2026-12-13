import { useState } from "react"
import { Button } from "@shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@shared/ui/dialog"
import { PlayerLogPanel, type LogSeat } from "./PlayerLogPanel"

export function PlayerLogDialog({ tournamentId, matchId, seats, live }: {
    tournamentId: string
    matchId: string
    seats: LogSeat[]
    live: boolean
}) {
    const [open, setOpen] = useState(false)
    return (
        <>
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
                Nhật ký thí sinh
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>Nhật ký thí sinh</DialogTitle>
                    </DialogHeader>
                    <PlayerLogPanel tournamentId={tournamentId} matchId={matchId} seats={seats} live={live} />
                </DialogContent>
            </Dialog>
        </>
    )
}
