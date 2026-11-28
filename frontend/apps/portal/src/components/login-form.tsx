import { useState, type SubmitEvent, type ReactNode } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { cn } from "cn"

import { Button } from "@shared/ui/button"
import { Card, CardContent } from "@shared/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@shared/ui/field"
import { Input } from "@shared/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@shared/ui/input-otp"
import { QRCode } from "@shared/ui/qr-code"

import {
  classifyMfaFailure,
  loginErrorMessage,
  useLogin,
  useVerifyMfa,
} from "@/lib/auth"

const CODE_LENGTH = 6

type Step =
  | { kind: "credentials"; notice?: string }
  | { kind: "code"; pendingToken: string; otpauthUri?: string; notice?: string }

function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? ""
  } catch {
    return ""
  }
}

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const [step, setStep] = useState<Step>({ kind: "credentials" })
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")

  const login = useLogin()
  const verify = useVerifyMfa()
  const navigate = useNavigate()
  const location = useLocation()

  const from = (location.state as { from?: string } | null)?.from ?? "/"

  const submitCredentials = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()

    login.mutate(
      { username, password },
      {
        onSuccess: (result) => {
          setPassword("")
          setCode("")
          const codeStep: Step = {
            kind: "code",
            pendingToken: result.pendingToken,
          }
          if (result.otpauthUri) codeStep.otpauthUri = result.otpauthUri
          setStep(codeStep)
        },
      }
    )
  }

  const submitCode = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step.kind !== "code") return

    verify.mutate(
      { pendingToken: step.pendingToken, code },
      {
        onSuccess: () => navigate(from, { replace: true }),

        onError: (error) => {
          const failure = classifyMfaFailure(error)
          setCode("")

          if (failure === "expired") {
            setStep({
              kind: "credentials",
              notice: "Phiên chờ đã hết hạn — đăng nhập lại.",
            })
            return
          }

          let notice = "Mã không đúng — kiểm tra ứng dụng rồi thử lại."
          if (failure === "rate-limited") notice = "Thử quá nhiều lần — chờ một phút rồi thử lại."
          if (failure === "reused") notice = "Mã này đã dùng rồi — chờ mã tiếp theo."
          setStep({
            ...step,
            notice,
          })
        },
      }
    )
  }

  let loginLabel = "Tiếp tục"
  if (login.isPending) loginLabel = "Đang đăng nhập…"

  let stepSlot: ReactNode = (
            <form className="p-6 md:p-8" onSubmit={submitCredentials}>
              <FieldGroup>
                <div className="flex flex-col items-center gap-2 text-center">
                  <h1 className="text-2xl font-bold">Đăng nhập</h1>
                  <p className="text-balance text-muted-foreground">
                    Dành cho ban điều hành AOC
                  </p>
                </div>
                <Field>
                  <FieldLabel htmlFor="username">Tên đăng nhập</FieldLabel>
                  <Input
                    id="username"
                    autoComplete="username"
                    placeholder="ADMIN"
                    autoFocus
                    required
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="password">Mật khẩu</FieldLabel>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
                {login.isError && (
                  <FieldError>{loginErrorMessage(login.error)}</FieldError>
                )}
                {step.notice && <FieldError>{step.notice}</FieldError>}
                <Field>
                  <Button type="submit" disabled={login.isPending}>
                    {loginLabel}
                  </Button>
                </Field>
              </FieldGroup>
            </form>
  )
  if (step.kind !== "credentials") {
    let titleText = "Mã xác thực hai lớp"
    if (step.otpauthUri) titleText = "Thiết lập ứng dụng xác thực"
    let hintText = "Nhập mã 6 chữ số đang hiện trong ứng dụng xác thực."
    if (step.otpauthUri) hintText = "Quét mã QR này bằng ứng dụng xác thực, rồi nhập mã 6 chữ số ứng dụng hiện ra."
    let verifyLabel = "Xác nhận"
    if (verify.isPending) verifyLabel = "Đang kiểm tra…"
    stepSlot = (
            <form className="p-6 md:p-8" onSubmit={submitCode}>
              <FieldGroup>
                <div className="flex flex-col items-center gap-2 text-center">
                  <h1 className="text-2xl font-bold">
                    {titleText}
                  </h1>
                  <p className="text-balance text-muted-foreground">
                    {hintText}
                  </p>
                </div>

                {step.otpauthUri && (
                  <div className="flex flex-col items-center gap-3">
                    <QRCode
                      value={step.otpauthUri}
                      title="Mã QR thiết lập ứng dụng xác thực"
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
                )}

                <Field>
                  <InputOTP
                    id="code"
                    maxLength={CODE_LENGTH}
                    value={code}
                    onChange={setCode}
                    autoFocus
                    containerClassName="justify-center"
                  >
                    <InputOTPGroup>
                      {Array.from({ length: CODE_LENGTH }, (_, index) => (
                        <InputOTPSlot 
                          key={index} 
                          index={index}
                          className="size-12 text-lg sm:size-12 sm:text-xl [&>div>div]:h-6"
                        />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                </Field>

                {step.notice && <FieldError>{step.notice}</FieldError>}

                <Field className="gap-4">
                  <Button
                    type="submit"
                    disabled={code.length !== CODE_LENGTH || verify.isPending}
                  >
                    {verifyLabel}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep({ kind: "credentials" })}
                  >
                    Làm lại từ đầu
                  </Button>
                </Field>
              </FieldGroup>
            </form>
    )
  }

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card className="overflow-hidden p-0">
        <CardContent className="p-0">{stepSlot}</CardContent>
      </Card>
    </div>
  )
}
