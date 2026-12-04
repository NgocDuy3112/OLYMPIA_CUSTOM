import { useId, type FormEvent } from "react"
import { Button } from "@shared/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@shared/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@shared/ui/field"
import type { PlayerRow } from "@/lib/players"

export function LeaveDialog({
    player,
    leaveTournament,
    leaveLabel,
    leavePending,
    leaveError,
    onTournamentChange,
    onClose,
    onSubmit,
}: {
    player: PlayerRow
    leaveTournament: string
    leaveLabel: string
    leavePending: boolean
    leaveError: string | null
    onTournamentChange: (value: string) => void
    onClose: () => void
    onSubmit: (event: FormEvent) => void
}) {
    const formId = useId()
    return (
        <Dialog open onOpenChange={(next) => { if (!next) onClose() }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Bỏ {player.displayName} khỏi giải</DialogTitle>
                </DialogHeader>

                <form id={formId} onSubmit={onSubmit}>
                    <FieldGroup>

                        <Field>
                            <FieldLabel htmlFor="leave-tournament">Giải</FieldLabel>
                            <select
                                id="leave-tournament"
                                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                                value={leaveTournament}
                                onChange={(event) => onTournamentChange(event.target.value)}
                            >
                                {player.enrollments.map((entry) => (
                                    <option key={entry.tournamentId} value={entry.tournamentId}>
                                        {entry.name}
                                    </option>
                                ))}
                            </select>
                            <FieldDescription>
                                Kết quả đã thi đấu vẫn được giữ; suất ở các trận chưa đấu
                                được trả lại.
                            </FieldDescription>
                        </Field>

                        {leaveError !== null && (
                            <p role="alert" className="text-sm text-destructive">
                                {leaveError}
                            </p>
                        )}
                    </FieldGroup>
                </form>

                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={onClose}
                        disabled={leavePending}
                    >
                        Huỷ
                    </Button>
                    <Button
                        type="submit"
                        form={formId}
                        variant="destructive"
                        disabled={leavePending || leaveTournament === ""}
                    >
                        {leaveLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
