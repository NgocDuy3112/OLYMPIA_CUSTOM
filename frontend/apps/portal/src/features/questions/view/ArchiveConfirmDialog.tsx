import { Archive, X } from "lucide-react"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import type { BankQuestion } from "../model"

export function ArchiveConfirmDialog({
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
                    <DialogTitle>Lưu trữ câu hỏi này?</DialogTitle>
                </DialogHeader>
                <div className="grid gap-3">
                    <p className="rounded-lg border px-3 py-2 text-sm text-foreground">
                        {row.questionText}
                    </p>
                    <p className="text-sm text-muted-foreground">
                        Câu đã lưu trữ thì không sửa được nữa: không sửa, không khôi phục, không
                        đăng lại. Các trận đã ghép từ câu này giữ bản sao đóng băng của nó.
                    </p>
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <DialogFooter>
                    <Button variant="outline" aria-label="Huỷ" title="Huỷ" onClick={onCancel} disabled={pending}>
                        <X className="size-4" aria-hidden />
                    </Button>
                    <Button aria-label="Lưu trữ" title="Lưu trữ" onClick={onConfirm} disabled={pending}>
                        <Archive className="size-4" aria-hidden />
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
