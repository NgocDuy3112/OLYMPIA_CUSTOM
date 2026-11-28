import { useState, type FormEvent } from "react"
import { Button } from "@shared/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@shared/ui/field"
import { Input } from "@shared/ui/input"

export interface PasswordFormValue {
    /** Absent on the first-set path: the invitee (or a Google-only player) has no password yet. */
    currentPassword?: string
    newPassword: string
}

export interface PasswordFormProps {
    /** `false` = first-set: the current-password field is not rendered at all. */
    hasPassword?: boolean
    /** The surface's floor — 12 for an operator (AdminService.MinPasswordLength), 8 for a player. */
    minLength: number
    pending: boolean
    /** Server message, already localised by the API. */
    error: string | null
    /** What the wrong-current-password message belongs to; defaults to the server message. */
    currentError?: string | null
    title?: string
    onSubmit: (value: PasswordFormValue) => void
}

/**
 * The password form, with no opinion about the surface it is rendered on: the page
 * owns the hook and the route (`/password` on each app), this component owns the
 * fields, the client-side checks and the busy/error states. The floor is a prop
 * because the two audiences have different ones (design-review §J4, Q2).
 */
export function PasswordForm({
    hasPassword = true,
    minLength,
    pending,
    error,
    currentError = null,
    title = "Đặt mật khẩu của bạn",
    onSubmit,
}: PasswordFormProps) {
    const [current, setCurrent] = useState("")
    const [next1, setNext1] = useState("")
    const [confirm, setConfirm] = useState("")

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (pending) return
        let value: PasswordFormValue = { newPassword: next1 }
        if (hasPassword) value = { ...value, currentPassword: current }
        onSubmit(value)
    }

    const mismatch = confirm.length > 0 && next1 !== confirm
    let clientError: string | null = null
    if (mismatch) clientError = "Hai ô mật khẩu mới chưa giống nhau."
    if (next1.length > 0) {
        if (next1.length < minLength) clientError = `Mật khẩu cần ít nhất ${minLength} ký tự.`
    }

    let submitLabel = hasPassword ? "Đặt mật khẩu" : "Đặt mật khẩu lần đầu"
    if (pending) submitLabel = "Đang lưu…"

    return (
        <form onSubmit={submit} aria-busy={pending}>
            <FieldGroup>
                <div className="flex flex-col gap-1 text-center">
                    <h1 className="font-display text-2xl font-bold uppercase leading-none text-foreground">
                        {title}
                    </h1>
                </div>

                {hasPassword && (
                    <Field>
                        <FieldLabel htmlFor="password-current">Mật khẩu ban điều hành cấp</FieldLabel>
                        <Input
                            id="password-current"
                            type="password"
                            autoComplete="current-password"
                            required
                            autoFocus
                            maxLength={256}
                            value={current}
                            onChange={(event) => setCurrent(event.target.value)}
                        />
                    </Field>
                )}

                <Field>
                    <FieldLabel htmlFor="password-new">Mật khẩu mới</FieldLabel>
                    <Input
                        id="password-new"
                        type="password"
                        autoComplete="new-password"
                        required
                        autoFocus={!hasPassword}
                        minLength={minLength}
                        maxLength={256}
                        value={next1}
                        onChange={(event) => setNext1(event.target.value)}
                    />
                    <FieldDescription>
                        Tối thiểu {minLength} ký tự — chỉ bạn biết nó, và từ đây ban điều
                        hành cũng không biết.
                    </FieldDescription>
                </Field>

                <Field>
                    <FieldLabel htmlFor="password-confirm">Nhập lại mật khẩu mới</FieldLabel>
                    <Input
                        id="password-confirm"
                        type="password"
                        autoComplete="new-password"
                        required
                        maxLength={256}
                        value={confirm}
                        onChange={(event) => setConfirm(event.target.value)}
                    />
                </Field>

                {clientError && <FieldError>{clientError}</FieldError>}
                {currentError && <FieldError>{currentError}</FieldError>}
                {error && !currentError && <FieldError>{error}</FieldError>}

                <Button
                    type="submit"
                    disabled={pending || Boolean(clientError) || next1.length < minLength}
                >
                    {submitLabel}
                </Button>
            </FieldGroup>
        </form>
    )
}
