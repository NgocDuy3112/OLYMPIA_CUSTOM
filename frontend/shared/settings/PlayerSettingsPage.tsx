import { Link } from "react-router-dom"
import { isUnauthorized, loginLink, useMe } from "@shared/session"
import { Card, CardContent, CardHeader } from "@shared/ui/card"
import { LoadingState } from "@shared/ui/state"
import { playerSettingsSections } from "./registry"
import type { SettingsMe } from "./types"

/**
 * `/settings` — the contestant's own account page (design-player-settings §3.3).
 * Lives in `shared/` so the results app can mount the same page later (Q9);
 * today only the gameplay app routes to it.
 *
 * The page owns the one `Me` query and hands it to every section, so adding a
 * section never adds a request (see `playerSettingsSections`).
 */
export function PlayerSettingsPage() {
    const me = useMe()

    if (me.isPending) return <LoadingState label="Đang tải tài khoản" />

    if (!me.data) {
        if (isUnauthorized(me.error) || me.error === null) {
            return (
                <div className="mx-auto flex w-full max-w-96 flex-col gap-4 px-4 py-10">
                    <Card>
                        <CardContent className="flex flex-col items-center gap-4 text-center">
                            <h1 className="font-display text-2xl font-bold uppercase leading-none text-foreground">
                                Tài khoản
                            </h1>
                            <p className="font-sans text-sm text-muted-foreground">
                                Phiên đăng nhập đã hết hạn — đăng nhập lại để xem cài đặt tài khoản.
                            </p>
                            <Link
                                to={loginLink("/settings")}
                                className="mx-auto rounded-lg bg-primary px-4 py-2 font-sans text-sm font-semibold text-primary-foreground"
                            >
                                Đăng nhập
                            </Link>
                        </CardContent>
                    </Card>
                </div>
            )
        }
        return (
            <div className="mx-auto flex w-full max-w-96 flex-col gap-4 px-4 py-10">
                <Card>
                    <CardContent className="flex flex-col items-center gap-4 text-center">
                        <h1 className="font-display text-2xl font-bold uppercase leading-none text-foreground">
                            Tài khoản
                        </h1>
                        <p role="alert" className="font-sans text-sm text-destructive">
                            Không tải được thông tin tài khoản — thử tải lại trang.
                        </p>
                    </CardContent>
                </Card>
            </div>
        )
    }

    // Structural, not a cast: the shared `Me` may not carry the optional fields
    // yet, and it must start showing them the moment they land.
    const view: SettingsMe = me.data

    return (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-10">
            <header className="flex flex-col gap-1">
                <h1 className="font-display text-2xl font-bold uppercase leading-none text-foreground">
                    Tài khoản
                </h1>
                <p className="font-sans text-sm text-muted-foreground">
                    Hồ sơ hiện trên bảng điểm của trận. Thay đổi ở đây chỉ áp dụng cho bạn.
                </p>
            </header>

            {playerSettingsSections.map((section) => (
                <section key={section.id} aria-labelledby={`settings-section-${section.id}`}>
                    <Card>
                        <CardHeader>
                            <h2
                                id={`settings-section-${section.id}`}
                                className="font-heading text-base leading-snug font-medium text-foreground"
                            >
                                {section.title}
                            </h2>
                        </CardHeader>
                        <CardContent>{section.render(view)}</CardContent>
                    </Card>
                </section>
            ))}

            <p className="font-sans text-sm text-muted-foreground">
                Dữ liệu của bạn được mô tả ở{" "}
                <Link to="/privacy" className="underline underline-offset-4 hover:text-foreground">
                    chính sách quyền riêng tư
                </Link>
                .
            </p>
        </div>
    )
}
