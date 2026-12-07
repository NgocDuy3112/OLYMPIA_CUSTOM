import { Trash2, X } from "lucide-react"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import type { BankQuestion } from "../model"
import { MathText } from "@shared/ui/math-text"

export function DeleteConfirmDialog({
    row,
    error,
    pending,
    onCancel,
    onConfirm,
}: {
    row: BankQuestion | null
    error: string | null
    pending: boolean
    onCancel: () => void
    onConfirm: () => void
}) {
    if (!row) return null
    return (
        <Dialog
            open
            onOpenChange={(next) => {
                if (next) return
                if (pending) return
                onCancel()
            }}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Xoá hẳn câu hỏi này?</DialogTitle>
                </DialogHeader>
                <div className="grid gap-3">
                    <p className="rounded-lg border px-3 py-2 text-sm text-foreground">
                        <MathText text={row.questionText} />
                    </p>
                    <p className="text-sm text-muted-foreground">
                        Câu bị xoá khỏi ngân hàng và không khôi phục được. Trận chưa bắt đầu
                        cũng mất câu này; trận đã hoặc đang diễn ra giữ bản sao đóng băng của
                        nó.
                    </p>
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <DialogFooter>
                    <Button variant="outline" aria-label="Huỷ" title="Huỷ" onClick={onCancel} disabled={pending}>
                        <X className="size-4" aria-hidden />
                    </Button>
                    <Button
                        variant="destructive"
                        aria-label="Xoá"
                        title="Xoá"
                        onClick={onConfirm}
                        disabled={pending}
                    >
                        <Trash2 className="size-4" aria-hidden />
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
