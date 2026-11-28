import { useState } from "react"
import { Link } from "react-router-dom"
import { LogOut } from "lucide-react"

import { Badge } from "@shared/ui/badge"
import { Button, buttonVariants } from "@shared/ui/button"
import { Card, CardContent } from "@shared/ui/card"
import { FieldDescription } from "@shared/ui/field"
import { Separator } from "@shared/ui/separator"
import { ErrorPanel, LoadingState } from "@shared/ui/state"
import type { Me } from "@shared/wire/me"
import { Page, PageHeader } from "@/components/page"
import { useLogout, useMe } from "@/lib/session"
import { MfaReenrollDialog } from "./account/MfaReenrollDialog"

function initialOf(name: string): string {
    const last = name.trim().split(/\s+/).at(-1) ?? ""
    return last.slice(0, 1).toUpperCase()
}

function emailBadgeOf(me: Me): { text: string; variant: "secondary" | "outline" | "destructive" } {
    if (me.email === null || me.email === undefined) return { text: "Chưa có email", variant: "outline" }
    if (me.emailVerified) return { text: "Đã xác thực", variant: "secondary" }
    return { text: "Chưa xác thực", variant: "destructive" }
}

/** `me` is read-only on this page (design-portal-account §Q4): no PATCH ships for v1. */
function ProfileSection({ me }: { me: Me }) {
    const emailBadge = emailBadgeOf(me)

    return (
        <section aria-labelledby="account-profile" className="flex flex-col gap-3">
            <h2 id="account-profile" className="text-sm font-semibold tracking-tight">
                Hồ sơ
            </h2>
            <Card>
                <CardContent className="flex flex-col gap-4">
                    <div className="flex items-center gap-4">
                        {me.avatarUrl ? (
                            <img
                                src={me.avatarUrl}
                                alt=""
                                className="size-14 shrink-0 rounded-full object-cover ring-1 ring-border"
                            />
                        ) : (
                            <span
                                aria-hidden
                                className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 font-display text-xl font-bold text-primary/70"
                            >
                                {initialOf(me.displayName)}
                            </span>
                        )}
                        <div className="flex min-w-0 flex-col gap-1">
                            <span className="truncate text-lg font-semibold">{me.displayName}</span>
                            <span className="font-mono text-sm text-muted-foreground">
                                {me.username}
                            </span>
                        </div>
                        <Badge variant={me.role === "ADMIN" ? "default" : "outline"} className="ml-auto">
                            {me.role}
                        </Badge>
                    </div>

                    <Separator />

                    <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                            <dt className="text-muted-foreground">Email</dt>
                            <dd className="flex flex-wrap items-center gap-2">
                                <span className={me.email ? "break-all" : "text-muted-foreground"}>
                                    {me.email ?? "—"}
                                </span>
                                {emailBadge && (
                                    <Badge variant={emailBadge.variant}>{emailBadge.text}</Badge>
                                )}
                            </dd>
                        </div>
                        <div className="flex flex-col gap-1">
                            <dt className="text-muted-foreground">Discord</dt>
                            <dd className="font-mono">
                                {me.discordId ?? <span className="text-muted-foreground">—</span>}
                            </dd>
                        </div>
                    </dl>

                    <FieldDescription>
                        Hồ sơ do ban điều hành quản lý — liên hệ admin nếu cần đổi tên hoặc email.
                    </FieldDescription>
                </CardContent>
            </Card>
        </section>
    )
}

function SecuritySection({ me }: { me: Me }) {
    const [open, setOpen] = useState(false)
    const [changed, setChanged] = useState(false)

    return (
        <section aria-labelledby="account-security" className="flex flex-col gap-3">
            <h2 id="account-security" className="text-sm font-semibold tracking-tight">
                Bảo mật
            </h2>
            <Card>
                <CardContent className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-col gap-1">
                            <span className="text-sm font-medium">Mật khẩu</span>
                            <span className="text-sm text-muted-foreground">
                                {me.hasPassword === false
                                    ? "Tài khoản chưa có mật khẩu — đặt một mật khẩu để tự đăng nhập."
                                    : "Đổi mật khẩu đăng nhập portal."}
                            </span>
                        </div>
                        <Link
                            to="/password"
                            className={buttonVariants({ variant: "outline" })}
                        >
                            {me.hasPassword === false ? "Đặt mật khẩu" : "Đổi mật khẩu"}
                        </Link>
                    </div>

                    <Separator />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 text-sm font-medium">
                                Xác thực hai lớp (TOTP)
                                <Badge variant={me.totpEnabled ? "secondary" : "destructive"}>
                                    {me.totpEnabled ? "Đang bật" : "Chưa bật"}
                                </Badge>
                            </span>
                            <span className="text-sm text-muted-foreground">
                                Mất điện thoại? Đổi sang thiết bị mới bằng mật khẩu của bạn.
                            </span>
                        </div>
                        <Button variant="outline" onClick={() => setOpen(true)}>
                            Đổi thiết bị xác thực
                        </Button>
                    </div>

                    {changed && (
                        <p role="status" className="text-sm text-muted-foreground">
                            Đã đổi thiết bị xác thực — lần đăng nhập sau dùng mã của thiết bị mới.
                        </p>
                    )}
                </CardContent>
            </Card>

            <MfaReenrollDialog
                open={open}
                onClose={() => setOpen(false)}
                onDone={() => setChanged(true)}
            />
        </section>
    )
}

function SessionSection() {
    const logout = useLogout()

    return (
        <section aria-labelledby="account-session" className="flex flex-col gap-3">
            <h2 id="account-session" className="text-sm font-semibold tracking-tight">
                Phiên đăng nhập
            </h2>
            <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm text-muted-foreground">
                        Phiên đăng nhập hết hạn sau 12 giờ. Đổi mật khẩu sẽ đăng xuất mọi thiết bị
                        khác.
                    </span>
                    <Button
                        variant="outline"
                        disabled={logout.isPending}
                        onClick={() => logout.mutate()}
                    >
                        <LogOut className="size-4" aria-hidden />
                        Đăng xuất
                    </Button>
                </CardContent>
            </Card>
        </section>
    )
}

/**
 * `/account` (design-portal-account §6.5) — everything an operator can read about their own
 * account, in three blocks. Read-only in v1 by owner decision Q4; the only writes are the
 * ones with their own pages or dialogs (password, MFA re-enroll, logout).
 */
export function AccountPage() {
    const me = useMe()

    if (me.isPending) return <LoadingState label="Đang tải tài khoản" />
    if (me.isError || !me.data) return <ErrorPanel message="Không tải được tài khoản." />

    return (
        <Page className="max-w-3xl">
            <PageHeader
                title="Tài khoản"
                description="Thông tin đăng nhập portal của bạn và cách bảo vệ nó."
            />
            <ProfileSection me={me.data} />
            <SecuritySection me={me.data} />
            <SessionSection />
        </Page>
    )
}
