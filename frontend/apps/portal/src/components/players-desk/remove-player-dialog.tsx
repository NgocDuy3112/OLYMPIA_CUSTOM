import { useId, type FormEvent } from "react"
import { X } from "lucide-react"
import { Button } from "@shared/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@shared/ui/dialog"
import { FieldDescription, FieldGroup } from "@shared/ui/field"
import type { PlayerRow } from "@/lib/players"

/**
 * The desk's "Bỏ" — two sizes of leaving in one dialog. A tournament chip with an × takes the
 * contestant off that one tournament and keeps the record; the Bỏ button erases the account
 * from the database, and every row that named it goes with it.
 */
export function RemovePlayerDialog({
    player,
    removeLabel,
    removePending,
    removeError,
    eraseLabel,
    erasePending,
    eraseError,
    onTournamentRemove,
    onClose,
    onSubmit,
}: {
    player: PlayerRow
    removeLabel: string
    removePending: boolean
    removeError: string | null
    eraseLabel: string
    erasePending: boolean
    eraseError: string | null
    onTournamentRemove: (tournamentId: string) => void
    onClose: () => void
    onSubmit: (event: FormEvent) => void
}) {
    const formId = useId()
    const busy = removePending || erasePending

    let tournamentsSlot = (
        <p className="text-sm text-muted-foreground">
            Chưa ghi danh giải nào — không có gì để gỡ.
        </p>
    )
    if (player.enrollments.length > 0) {
        tournamentsSlot = (
            <div className="flex flex-wrap gap-1.5">
                {player.enrollments.map((entry) => {
                    const label = entry.current ? `${entry.name} · hiện tại` : entry.name
                    let chipTitle = `Gỡ khỏi ${entry.name}`
                    if (entry.closed) chipTitle = `Gỡ khỏi ${entry.name} (giải đã đóng)`
                    return (
                        <button
                            key={entry.tournamentId}
                            type="button"
                            onClick={() => onTournamentRemove(entry.tournamentId)}
                            disabled={busy}
                            aria-label={chipTitle}
                            title={`${chipTitle} — kết quả đã thi đấu vẫn được giữ`}
                            className="inline-flex h-6 max-w-56 items-center gap-1 rounded-full border border-input bg-secondary px-2 text-xs font-medium text-secondary-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                        >
                            <span className="truncate">{label}</span>
                            <X className="size-3 shrink-0" aria-hidden />
                        </button>
                    )
                })}
            </div>
        )
    }

    return (
        <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose() }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Bỏ {player.displayName}</DialogTitle>
                </DialogHeader>

                <form id={formId} onSubmit={onSubmit}>
                    <FieldGroup>
                        <div className="grid gap-1.5">
                            <span className="text-sm font-medium">Đã ghi danh</span>
                            {tournamentsSlot}
                            {removePending && (
                                <p role="status" className="text-sm text-muted-foreground">
                                    {removeLabel}
                                </p>
                            )}
                            <FieldDescription>
                                Bấm × để gỡ khỏi một giải. Kết quả đã thi đấu vẫn được giữ;
                                suất ở các trận chưa đấu được trả lại.
                            </FieldDescription>
                            {removeError !== null && (
                                <p role="alert" className="text-sm text-destructive">
                                    {removeError}
                                </p>
                            )}
                        </div>

                        <div className="grid gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                            <span className="text-sm font-medium text-destructive">
                                Bỏ hẳn khỏi hệ thống
                            </span>
                            <FieldDescription>
                                Tài khoản bị xoá khỏi cơ sở dữ liệu, cùng ghi danh, đáp án,
                                sự kiện và điểm số của {player.displayName}. Không hoàn tác được.
                            </FieldDescription>
                            {eraseError !== null && (
                                <p role="alert" className="text-sm text-destructive">
                                    {eraseError}
                                </p>
                            )}
                        </div>
                    </FieldGroup>
                </form>

                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={onClose}
                        disabled={busy}
                    >
                        Huỷ
                    </Button>
                    <Button
                        type="submit"
                        form={formId}
                        variant="destructive"
                        disabled={busy}
                        title="Xoá tài khoản khỏi cơ sở dữ liệu"
                    >
                        {eraseLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
