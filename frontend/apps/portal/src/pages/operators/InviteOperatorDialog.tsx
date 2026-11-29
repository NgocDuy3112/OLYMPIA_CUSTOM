import { Copy } from "lucide-react"
import { errorMessage } from "@shared/lib/error-text"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import { Input } from "@shared/ui/input"
import { ErrorPanel } from "@/components/page"
import { useCopyFeedback } from "../copy-feedback"
import { useInviteOperatorForm, type InviteForm } from "./model"

function AcceptInviteForm({ form, token }: { form: InviteForm; token: string }) {
    if (form.accepted) {
        return (
            <p role="status" className="text-sm text-muted-foreground">
                Đã nhận lời mời — {form.fields.username} có thể đăng nhập bằng mật khẩu này.
            </p>
        )
    }

    return (
        <form
            className="grid gap-2"
            onSubmit={(event) => {
                event.preventDefault()
                form.accept.mutate({ token, password: form.fields.password })
            }}
        >
            <label className="text-sm font-medium" htmlFor="invite-password">Mật khẩu</label>
            <Input
                id="invite-password"
                type="password"
                autoComplete="new-password"
                value={form.fields.password}
                onChange={(event) => form.setPassword(event.target.value)}
            />
            <label className="text-sm font-medium" htmlFor="invite-confirm">Nhập lại mật khẩu</label>
            <Input
                id="invite-confirm"
                type="password"
                autoComplete="new-password"
                value={form.fields.confirmPassword}
                onChange={(event) => form.setConfirmPassword(event.target.value)}
            />
            {form.acceptReason !== null && (
                <p className="text-xs text-muted-foreground">{form.acceptReason}</p>
            )}
            {form.accept.isError && <ErrorPanel message={errorMessage(form.accept.error)} />}
            <Button type="submit" disabled={form.acceptReason !== null || form.accept.isPending}>
                Nhận lời mời
            </Button>
        </form>
    )
}

export function InviteOperatorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    const form = useInviteOperatorForm()
    const { copied, copy } = useCopyFeedback()

    const close = () => {
        form.reset()
        onClose()
    }

    const handleOpenChange = (next: boolean) => {
        if (next) return
        if (form.busy) return
        close()
    }

    const { inviteToken } = form
    if (inviteToken) {
        return (
            <Dialog open={open} onOpenChange={handleOpenChange}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Đã tạo lời mời — chỉ hiện một lần</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-2">
                        <div className="flex items-center gap-2 rounded-lg border bg-muted/50 p-3">
                            <code className="min-w-0 flex-1 break-all font-mono text-xs">{inviteToken}</code>
                            <Button type="button" variant="outline" size="sm" onClick={() => copy(inviteToken)}>
                                <Copy className="size-3.5" aria-hidden />
                                <span aria-live="polite">{copied ? "Đã chép" : "Chép"}</span>
                            </Button>
                        </div>
                        <AcceptInviteForm form={form} token={inviteToken} />
                    </div>
                    <DialogFooter>
                        <Button onClick={close}>Xong</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        )
    }

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <form
                    className="grid gap-4"
                    onSubmit={(event) => {
                        event.preventDefault()
                        if (form.createReason === null && !form.create.isPending) form.create.mutate()
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>Người vận hành mới</DialogTitle>
                    </DialogHeader>

                    <div className="grid gap-4">
                        <div className="grid gap-2">
                            <label className="text-sm font-medium" htmlFor="op-username">Tên đăng nhập</label>
                            <Input
                                id="op-username"
                                value={form.fields.username}
                                onChange={(event) => form.setUsername(event.target.value)}
                                placeholder="ngoc.duy"
                                maxLength={50}
                            />
                        </div>
                        <div className="grid gap-2">
                            <label className="text-sm font-medium" htmlFor="op-name">Tên hiển thị (không bắt buộc)</label>
                            <Input
                                id="op-name"
                                value={form.fields.displayName}
                                onChange={(event) => form.setDisplayName(event.target.value)}
                                placeholder="Ngọc Duy"
                                maxLength={100}
                            />
                        </div>
                        <div className="grid gap-2">
                            <label className="text-sm font-medium" htmlFor="op-email">Email (không bắt buộc)</label>
                            <Input
                                id="op-email"
                                type="email"
                                autoComplete="off"
                                value={form.fields.email}
                                onChange={(event) => form.setEmail(event.target.value)}
                                placeholder="duy@example.com"
                                maxLength={255}
                            />
                            <p className="text-xs text-muted-foreground">
                                Chỉ dùng để khôi phục tài khoản — chưa có email xác thực.
                            </p>
                        </div>
                        {form.fields.error && <p role="alert" className="text-sm text-destructive">{form.fields.error}</p>}
                    </div>

                    <DialogFooter className="items-center gap-2">
                        <span className="mr-auto text-xs text-muted-foreground">{form.createReason}</span>
                        <Button type="button" variant="outline" onClick={close}>
                            Huỷ
                        </Button>
                        <Button type="submit" disabled={form.createReason !== null || form.create.isPending}>
                            {form.createLabel}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
