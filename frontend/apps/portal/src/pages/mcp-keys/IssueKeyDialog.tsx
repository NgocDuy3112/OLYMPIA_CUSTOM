import { Copy } from "lucide-react"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import { Input } from "@shared/ui/input"
import { useCopyFeedback } from "../copy-feedback"
import { useIssueKeyForm, type ScopeInfo } from "./model"

export function IssueKeyDialog({
    open,
    onClose,
    catalogue,
}: {
    open: boolean
    onClose: () => void
    catalogue: ScopeInfo[]
}) {
    const form = useIssueKeyForm(catalogue)
    const { copied, copy } = useCopyFeedback()

    const close = () => {
        form.reset()
        onClose()
    }

    const { issued } = form
    if (issued) {
        return (
            <Dialog open={open} onOpenChange={(next) => { if (!next) close() }}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Đã cấp khoá — chỉ hiện một lần</DialogTitle>
                    </DialogHeader>
                    <div className="flex items-center gap-2 rounded-lg border bg-muted/50 p-3">
                        <code className="min-w-0 flex-1 break-all font-mono text-xs">{issued}</code>
                        <Button type="button" variant="outline" size="sm" onClick={() => copy(issued)}>
                            <Copy className="size-3.5" aria-hidden />
                            <span aria-live="polite">{copied ? "Đã chép" : "Chép"}</span>
                        </Button>
                    </div>
                    <DialogFooter>
                        <Button onClick={close}>Xong</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        )
    }

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (next) return
                if (form.isPending) return
                close()
            }}
        >
            <DialogContent className="sm:max-w-lg">
                <form
                    className="grid gap-4"
                    onSubmit={(event) => {
                        event.preventDefault()
                        if (form.reason === null && !form.isPending) form.issue()
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Khoá MCP mới</DialogTitle>
                    </DialogHeader>

                    <div className="grid gap-4">
                        <div className="grid gap-2">
                            <label className="text-sm font-medium" htmlFor="key-label">Nhãn</label>
                            <Input
                                id="key-label"
                                value={form.fields.label}
                                onChange={(event) => form.setLabel(event.target.value)}
                                placeholder="CI bot · chỉ đọc"
                                maxLength={100}
                            />
                        </div>

                        <div className="grid gap-2">
                            <span className="text-sm font-medium">Phạm vi</span>
                            <div className="grid gap-2">
                                {catalogue.map((scope) => (
                                    <label key={scope.id} className="flex cursor-pointer items-center gap-2 text-sm">
                                        <input
                                            type="checkbox"
                                            checked={form.fields.selected.includes(scope.id)}
                                            onChange={() => form.toggleScope(scope.id)}
                                            className="size-4 shrink-0"
                                        />
                                        <span>{scope.title}</span>
                                        <span className="font-mono text-xs text-muted-foreground">{scope.id}</span>
                                    </label>
                                ))}
                            </div>
                        </div>

                        <div className="grid gap-2">
                            <label className="text-sm font-medium" htmlFor="key-expires">Hết hạn (không bắt buộc)</label>
                            <Input
                                id="key-expires"
                                type="date"
                                value={form.fields.expiresOn}
                                onChange={(event) => form.setExpiresOn(event.target.value)}
                            />
                        </div>

                        {form.fields.error && <p role="alert" className="text-sm text-destructive">{form.fields.error}</p>}
                    </div>

                    <DialogFooter className="items-center gap-2">
                        <span className="mr-auto text-xs text-muted-foreground">{form.reason}</span>
                        <Button type="button" variant="outline" onClick={close}>
                            Huỷ
                        </Button>
                        <Button type="submit" disabled={form.reason !== null || form.isPending}>
                            {form.issueLabel}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
