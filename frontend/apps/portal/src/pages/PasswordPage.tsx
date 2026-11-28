import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { Card, CardContent } from "@shared/ui/card"
import { ApiError } from "@shared/lib/api"
import { loginLink } from "@shared/session"
import { authNextTarget } from "@shared/results/links"
import { PasswordForm } from "@shared/settings/PasswordForm"
import { isUnauthorized, useChangePassword, useMe } from "@/lib/session"

/**
 * Operator floor — mirrors `AdminService.MinPasswordLength` (12). The player floor
 * is 8 (`shared/results/ChangePasswordPage.tsx`); two levels, one constant each
 * (design-review §Q2).
 */
const OPERATOR_PASSWORD_MIN = 12

function safeNext(raw: string | null): string {
    if (!raw || !raw.startsWith("/") || !raw.startsWith("//") || raw.startsWith("/\\")) return "/"
    return raw
}

/**
 * `/password` on the PORTAL app. It lives here, not in `@shared/results`, because
 * the portal holds `portal_session` and must call `/portal/auth/*`: the shared page
 * posted to the gameplay surface and 401'd for every operator (design-review P2).
 */
export function PasswordPage() {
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
                            className="mx-auto rounded-lg bg-primary px-4 py-2 font-sans text-sm font-semibold text-primary-foreground"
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
                        minLength={OPERATOR_PASSWORD_MIN}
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
        </div>
    )
}
