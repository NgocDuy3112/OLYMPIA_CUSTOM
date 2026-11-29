import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { cn } from "cn"
import { Card, CardContent } from "@shared/ui/card"
import { buttonVariants } from "@shared/ui/button"
import { ApiError } from "@shared/lib/api"
import { isUnauthorized, loginLink, useChangePassword, useMe } from "@shared/session"
import { authNextTarget } from "@shared/results/links"
import { PasswordForm } from "@shared/settings/PasswordForm"

/** Player floor. The operator floor is 12 — see `apps/portal/src/pages/PasswordPage.tsx`. */
export const PASSWORD_MIN = 8

function safeNext(raw: string | null): string {
    if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/"
    return raw
}

/**
 * `/password` on the GAMEPLAY and RESULTS apps: talks to `/api/auth/me` and
 * `/api/auth/change-password` (`@shared/session`), i.e. the gameplay surface.
 * The portal has its own page (`apps/portal/src/pages/PasswordPage.tsx`) because
 * it holds a different cookie — see design-review §J4: never a `surface` prop.
 */
export function ChangePasswordPage({ minLength = PASSWORD_MIN }: { minLength?: number }) {
    const [params] = useSearchParams()
    const navigate = useNavigate()
    const me = useMe()
    const change = useChangePassword()

    const back = safeNext(params.get("next"))
    const signedOut = isUnauthorized(me.error) || me.data === null
    const hasPassword = me.data?.hasPassword ?? true

    if (signedOut) {
        return (
            <div className="mx-auto flex w-full max-w-96 flex-col gap-4 px-4 py-10">
                <Card>
                    <CardContent className="flex flex-col gap-4 text-center">
                        <div className="flex flex-col gap-1">
                            <h1 className="font-display text-2xl font-bold uppercase leading-none text-foreground">
                                Đặt mật khẩu
                            </h1>
                        </div>
                        <Link
                            to={loginLink(`/password?next=${encodeURIComponent(back)}`)}
                            className={cn(buttonVariants({ size: "lg" }), "mx-auto")}
                        >
                            Đăng nhập
                        </Link>
                    </CardContent>
                </Card>
            </div>
        )
    }

    let wrongCurrent: string | null = null
    if (change.error instanceof ApiError) {
        if (change.error.status === 401) wrongCurrent = change.error.message
    }
    let otherError: string | null = null
    if (change.error) {
        if (!wrongCurrent) otherError = change.error.message
    }

    return (
        <div className="mx-auto flex w-full max-w-96 flex-col gap-4 px-4 py-10">
            <Card>
                <CardContent>
                    <PasswordForm
                        hasPassword={hasPassword}
                        minLength={minLength}
                        pending={change.isPending}
                        error={otherError}
                        currentError={wrongCurrent}
                        title={hasPassword ? "Đặt mật khẩu của bạn" : "Đặt mật khẩu lần đầu"}
                        onSubmit={(value) => {
                            change.mutate(value, {
                                onSuccess: () => {
                                    const target = authNextTarget(back)
                                    if (target.startsWith("http")) window.location.assign(target)
                                    else navigate(target, { replace: true })
                                },
                            })
                        }}
                    />
                </CardContent>
            </Card>

            <p className="text-center font-sans text-xs leading-relaxed text-muted-foreground">
                Đây là mật khẩu của bạn — xem{" "}
                <Link to="/privacy" className="underline underline-offset-2 hover:text-foreground">
                    Chính sách quyền riêng tư
                </Link>
            </p>
        </div>
    )
}
