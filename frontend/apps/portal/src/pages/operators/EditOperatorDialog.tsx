import { useId, useState, type FormEvent } from "react"
import { errorMessage } from "@shared/lib/error-text"
import { Button } from "@shared/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@shared/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@shared/ui/field"
import { Input } from "@shared/ui/input"
import { useUpdateOperator } from "./api"
import type { Operator } from "./model"

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,50}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function EditOperatorDialog({
    operator,
    onClose,
}: {
    operator: Operator
    onClose: () => void
}) {
    const formId = useId()
    const update = useUpdateOperator()
    const [username, setUsername] = useState(operator.username)
    const [displayName, setDisplayName] = useState(operator.displayName)
    const [email, setEmail] = useState(operator.email ?? "")

    const usernameValue = username.trim()
    const displayValue = displayName.trim()
    const emailValue = email.trim()

    let problem: string | null = null
    if (!USERNAME_PATTERN.test(usernameValue)) {
        problem = "Tên đăng nhập 3–50 ký tự: chữ, số, dấu chấm, gạch ngang, gạch dưới"
    } else if (!displayValue) {
        problem = "Cần có tên hiển thị"
    } else if (emailValue && !EMAIL_PATTERN.test(emailValue)) {
        problem = "Email này trông chưa đúng"
    }

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (problem !== null || update.isPending) return
        update.mutate(
            {
                userId: operator.id,
                username: usernameValue,
                displayName: displayValue,
                email: emailValue === "" ? null : emailValue,
            },
            { onSuccess: () => onClose() }
        )
    }

    return (
        <Dialog open onOpenChange={(next) => { if (!next && !update.isPending) onClose() }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Sửa người vận hành</DialogTitle>
                </DialogHeader>
                <form id={formId} onSubmit={submit}>
                    <FieldGroup>
                        <Field>
                            <FieldLabel htmlFor="op-username">Tên đăng nhập</FieldLabel>
                            <Input
                                id="op-username"
                                value={username}
                                onChange={(event) => setUsername(event.target.value)}
                                autoComplete="off"
                            />
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="op-display">Tên hiển thị</FieldLabel>
                            <Input
                                id="op-display"
                                value={displayName}
                                onChange={(event) => setDisplayName(event.target.value)}
                            />
                        </Field>
                        <Field>
                            <FieldLabel htmlFor="op-email">Email (không bắt buộc)</FieldLabel>
                            <Input
                                id="op-email"
                                type="email"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                placeholder="để trống nếu không cần khôi phục mật khẩu"
                            />
                        </Field>

                        {problem !== null && <p className="text-xs text-muted-foreground">{problem}</p>}
                        {update.isError && (
                            <p role="alert" className="text-sm text-destructive">
                                {errorMessage(update.error)}
                            </p>
                        )}
                    </FieldGroup>
                </form>
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onClose} disabled={update.isPending}>
                        Huỷ
                    </Button>
                    <Button
                        type="submit"
                        form={formId}
                        disabled={problem !== null || update.isPending}
                    >
                        {update.isPending ? "Đang lưu…" : "Lưu"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
