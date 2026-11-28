import { useState } from "react"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@shared/ui/field"
import { Input } from "@shared/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@shared/ui/input-otp"
import { QRCode } from "@shared/ui/qr-code"
import { useReenrollMfa, useVerifyMfa } from "@/lib/auth"

const CODE_LENGTH = 6

function secretFromUri(uri: string): string {
    try {
        return new URL(uri).searchParams.get("secret") ?? ""
    } catch {
        return ""
    }
}

type Step =
    | { kind: "password" }
    | { kind: "code"; pendingToken: string; otpauthUri: string }

/**
 * D2 (design-portal-account §6.4) — a lost phone must not lose the account. The operator
 * proves the account password, scans a fresh secret and confirms it with the same
 * `POST /portal/auth/mfa` the first login goes through, so the "MFA on/off" flag is set in
 * exactly one place on the server. The dialog owns nothing after confirm: the caller
 * invalidates `["me"]`, which is what the Security block reads.
 */
export function MfaReenrollDialog({
    open,
    onClose,
    onDone,
}: {
    open: boolean
    onClose: () => void
    onDone: () => void
}) {
    const [step, setStep] = useState<Step>({ kind: "password" })
    const [password, setPassword] = useState("")
    const [code, setCode] = useState("")

    const reenroll = useReenrollMfa()
    const verify = useVerifyMfa()

    const close = () => {
        setStep({ kind: "password" })
        setPassword("")
        setCode("")
        reenroll.reset()
        verify.reset()
        onClose()
    }

    let reenrollError: string | null = null
    if (reenroll.isError) reenrollError = errorTextOf(reenroll.error)

    let verifyError: string | null = null
    if (verify.isError) verifyError = errorTextOf(verify.error)

    return (
        <Dialog open={open} onOpenChange={(next) => (next ? undefined : close())}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Đổi thiết bị xác thực</DialogTitle>
                    <DialogDescription>
                        {step.kind === "password"
                            ? "Nhập mật khẩu hiện tại để chứng minh đây là bạn. Mã từ thiết bị cũ sẽ hết hiệu lực."
                            : "Quét mã bằng ứng dụng xác thực, rồi nhập 6 số ứng dụng hiện ra."}
                    </DialogDescription>
                </DialogHeader>

                {step.kind === "password" ? (
                    <form
                        aria-busy={reenroll.isPending}
                        onSubmit={(event) => {
                            event.preventDefault()
                            reenroll.mutate(
                                { currentPassword: password },
                                {
                                    onSuccess: (result) => {
                                        setPassword("")
                                        setCode("")
                                        setStep({
                                            kind: "code",
                                            pendingToken: result.pendingToken,
                                            otpauthUri: result.otpauthUri,
                                        })
                                    },
                                }
                            )
                        }}
                    >
                        <FieldGroup>
                            <Field>
                                <FieldLabel htmlFor="mfa-current">Mật khẩu hiện tại</FieldLabel>
                                <Input
                                    id="mfa-current"
                                    type="password"
                                    autoComplete="current-password"
                                    required
                                    autoFocus
                                    maxLength={256}
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                />
                            </Field>
                            {reenrollError && <FieldError>{reenrollError}</FieldError>}
                            <DialogFooter>
                                <Button type="button" variant="outline" onClick={close}>
                                    Huỷ
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={password.length === 0 || reenroll.isPending}
                                >
                                    {reenroll.isPending ? "Đang tạo…" : "Tiếp tục"}
                                </Button>
                            </DialogFooter>
                        </FieldGroup>
                    </form>
                ) : (
                    <form
                        aria-busy={verify.isPending}
                        onSubmit={(event) => {
                            event.preventDefault()
                            verify.mutate(
                                { pendingToken: step.pendingToken, code },
                                {
                                    onSuccess: () => {
                                        onDone()
                                        close()
                                    },
                                }
                            )
                        }}
                    >
                        <FieldGroup>
                            <div className="flex flex-col items-center gap-3">
                                <QRCode
                                    value={step.otpauthUri}
                                    title="Mã QR của thiết bị xác thực mới"
                                />
                                {secretFromUri(step.otpauthUri) && (
                                    <FieldDescription className="text-center">
                                        Không quét được? Nhập tay khoá này:
                                        <code className="mt-1 block font-mono text-xs break-all">
                                            {secretFromUri(step.otpauthUri)}
                                        </code>
                                    </FieldDescription>
                                )}
                            </div>
                            <Field>
                                <FieldLabel htmlFor="mfa-code">Mã 6 số</FieldLabel>
                                <InputOTP
                                    id="mfa-code"
                                    maxLength={CODE_LENGTH}
                                    value={code}
                                    onChange={setCode}
                                    autoFocus
                                    containerClassName="justify-center"
                                >
                                    <InputOTPGroup>
                                        {Array.from({ length: CODE_LENGTH }, (_, index) => (
                                            <InputOTPSlot key={index} index={index} />
                                        ))}
                                    </InputOTPGroup>
                                </InputOTP>
                            </Field>
                            {verifyError && <FieldError>{verifyError}</FieldError>}
                            <DialogFooter>
                                <Button type="button" variant="outline" onClick={close}>
                                    Huỷ
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={code.length !== CODE_LENGTH || verify.isPending}
                                >
                                    {verify.isPending ? "Đang xác nhận…" : "Xác nhận"}
                                </Button>
                            </DialogFooter>
                        </FieldGroup>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    )
}

function errorTextOf(error: unknown): string {
    if (error instanceof Error) return error.message
    return "Không đổi được thiết bị xác thực — thử lại."
}
