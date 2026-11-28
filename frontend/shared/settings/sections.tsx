import { useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api, ApiError } from "@shared/lib/api"
import { ME_QUERY_KEY } from "@shared/session"
import { Badge } from "@shared/ui/badge"
import { Button, buttonVariants } from "@shared/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@shared/ui/field"
import { Input } from "@shared/ui/input"
import type { SettingsMe } from "./types"
import { useUpdateProfile } from "./use-update-profile"

/** Mirrors `PlayerProfileRules.DisplayName` on the server (design §3.2b). */
const DISPLAY_NAME_MAX = 100
/** Mirrors `RosterRoutes.DiscordPattern` — the desk and this form accept one shape. */
const DISCORD_PATTERN = /^[0-9]{15,30}$/

/** Mirrors `MediaStorage.AvatarMaxBytes` and `AvatarService.Allowed` on the server. */
const AVATAR_MAX_BYTES = 2 * 1024 * 1024
const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const
const AVATAR_ACCEPT = AVATAR_TYPES.join(",")

/**
 * `POST /api/auth/avatar` — multipart, one file, the session user only. `api()`
 * already leaves the Content-Type to the browser for a `FormData` body and sends
 * `credentials: "include"`, so no second fetch wrapper is needed here.
 */
function useUploadAvatar() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (file: File) => {
            const form = new FormData()
            form.append("file", file, file.name)
            return api<{ avatarUrl: string }>("/api/auth/avatar", { method: "POST", body: form })
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
        },
    })
}

/**
 * `DELETE /api/auth/avatar` — clears the stored avatar (200 `{avatarUrl: null}`).
 * A Google account gets one filled back in at its next sign-in, because the
 * Google sync only fills an empty avatar; that is expected, not a bug.
 */
function useRemoveAvatar() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: () => api<{ avatarUrl: null }>("/api/auth/avatar", { method: "DELETE" }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
        },
    })
}

/**
 * What the client can refuse before spending a 2 MB round trip. The server
 * checks the same three things again — this is a courtesy, not the guard.
 */
function avatarRefusalOf(file: File): string | null {
    if (!AVATAR_TYPES.includes(file.type as (typeof AVATAR_TYPES)[number])) {
        return "Ảnh đại diện phải là PNG, JPEG hoặc WebP."
    }
    if (file.size > AVATAR_MAX_BYTES) return "Ảnh đại diện tối đa 2 MB."
    if (file.size === 0) return "Tệp ảnh rỗng — chọn ảnh khác."
    return null
}

function initialOf(name: string): string {
    const last = name.trim().split(/\s+/).at(-1) ?? ""
    return last.slice(0, 1).toUpperCase()
}

/**
 * The server's message is only trustworthy when it was written for players;
 * a conflict carries the other person's id, so it gets the desk's own sentence.
 */
function errorTextOf(error: unknown, conflict: string): string | null {
    if (!error) return null
    if (error instanceof ApiError) {
        if (error.status === 409) return conflict
        return error.message
    }
    if (error instanceof Error) return error.message
    return conflict
}

function Avatar({ me }: { me: SettingsMe }) {
    if (me.avatarUrl) {
        return (
            <img
                src={me.avatarUrl}
                alt=""
                className="size-14 shrink-0 rounded-full object-cover ring-1 ring-border"
            />
        )
    }
    return (
        <span
            aria-hidden
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 font-display text-xl font-bold text-primary/70"
        >
            {initialOf(me.displayName)}
        </span>
    )
}

export function ProfileSection({ me }: { me: SettingsMe }) {
    const save = useUpdateProfile()
    const avatar = useUploadAvatar()
    const avatarRemove = useRemoveAvatar()
    const [draft, setDraft] = useState({ base: me.displayName, value: me.displayName })
    // What we last saved, not a boolean: the refetch that follows a save is the
    // proof it landed, and the draft folds back onto it in the same render.
    const [savedName, setSavedName] = useState<string | null>(null)
    const [avatarError, setAvatarError] = useState<string | null>(null)
    const [avatarSaved, setAvatarSaved] = useState(false)
    const [avatarRemoved, setAvatarRemoved] = useState(false)

    const onPickAvatar = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        // The same input must be able to send the same file twice (retry after a refusal).
        event.target.value = ""
        if (!file) return
        setAvatarSaved(false)
        setAvatarRemoved(false)
        const refusal = avatarRefusalOf(file)
        setAvatarError(refusal)
        if (refusal !== null) return
        avatar.mutate(file, { onSuccess: () => setAvatarSaved(true) })
    }

    const onRemoveAvatar = () => {
        setAvatarSaved(false)
        setAvatarRemoved(false)
        setAvatarError(null)
        avatarRemove.mutate(undefined, { onSuccess: () => setAvatarRemoved(true) })
    }

    if (draft.base !== me.displayName) setDraft({ base: me.displayName, value: me.displayName })

    const trimmed = draft.value.trim()
    let clientError: string | null = null
    if (trimmed.length === 0) clientError = "Tên hiển thị không được để trống."
    else if (trimmed.length > DISPLAY_NAME_MAX) {
        clientError = `Tên hiển thị tối đa ${DISPLAY_NAME_MAX} ký tự.`
    }
    const dirty = trimmed !== me.displayName
    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!dirty || clientError !== null || save.isPending) return
        save.mutate({ displayName: trimmed }, { onSuccess: () => setSavedName(trimmed) })
    }
    const serverError = errorTextOf(save.error, "Không lưu được tên hiển thị — thử lại.")
    const saved = savedName !== null && savedName === me.displayName
    const avatarServerError = errorTextOf(avatar.error, "Không tải ảnh lên được — thử lại.")
    const avatarRemoveError = errorTextOf(avatarRemove.error, "Không xoá được ảnh đại diện — thử lại.")

    return (
        <form onSubmit={submit} aria-busy={save.isPending}>
            <FieldGroup>
                <div className="flex items-center gap-3">
                    <Avatar me={me} />
                    <div className="flex min-w-0 flex-col gap-1">
                        <span className="truncate font-display font-semibold text-foreground">
                            {me.displayName}
                        </span>
                        <span className="font-sans text-sm text-muted-foreground">
                            PNG, JPEG hoặc WebP, tối đa 2 MB. Ảnh bạn tải lên được giữ nguyên kể cả
                            khi đăng nhập Google lần sau.
                        </span>
                    </div>
                </div>

                <div className="flex flex-col gap-2">
                    <label
                        htmlFor="settings-avatar"
                        className="font-sans text-sm font-medium text-foreground"
                    >
                        Ảnh đại diện
                    </label>
                    <input
                        id="settings-avatar"
                        type="file"
                        accept={AVATAR_ACCEPT}
                        disabled={avatar.isPending}
                        onChange={onPickAvatar}
                        className="font-sans text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:font-sans file:text-sm file:font-medium file:text-foreground hover:file:bg-muted"
                    />
                    {avatar.isPending && (
                        <span className="font-sans text-sm text-muted-foreground">
                            Đang tải ảnh lên…
                        </span>
                    )}
                    {me.avatarUrl !== null && (
                        <div>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={onRemoveAvatar}
                                disabled={avatarRemove.isPending}
                            >
                                {avatarRemove.isPending ? "Đang xoá…" : "Xoá ảnh đại diện"}
                            </Button>
                        </div>
                    )}
                    {avatarError !== null && <FieldError>{avatarError}</FieldError>}
                    {avatarError === null && avatarServerError !== null && (
                        <FieldError>{avatarServerError}</FieldError>
                    )}
                    {avatarRemoveError !== null && <FieldError>{avatarRemoveError}</FieldError>}
                    {avatarSaved && (
                        <span role="status" className="font-sans text-sm text-muted-foreground">
                            Đã cập nhật ảnh đại diện.
                        </span>
                    )}
                    {avatarRemoved && (
                        <span role="status" className="font-sans text-sm text-muted-foreground">
                            Đã xoá ảnh đại diện.
                        </span>
                    )}
                </div>

                <Field>
                    <FieldLabel htmlFor="settings-display-name">Tên hiển thị</FieldLabel>
                    <Input
                        id="settings-display-name"
                        value={draft.value}
                        autoComplete="name"
                        onChange={(event) => {
                            setSavedName(null)
                            setDraft({ base: draft.base, value: event.target.value })
                        }}
                    />
                    <FieldDescription>
                        Tên này hiện trên bảng điểm và các màn hình của trận. Tối đa{" "}
                        {DISPLAY_NAME_MAX} ký tự.
                    </FieldDescription>
                </Field>

                {clientError !== null && <FieldError>{clientError}</FieldError>}
                {serverError !== null && <FieldError>{serverError}</FieldError>}

                <div className="flex items-center gap-3">
                    <Button type="submit" disabled={!dirty || clientError !== null || save.isPending}>
                        {save.isPending ? "Đang lưu…" : "Lưu tên"}
                    </Button>
                    {saved && (
                        <span role="status" className="font-sans text-sm text-muted-foreground">
                            Đã lưu tên hiển thị.
                        </span>
                    )}
                </div>
            </FieldGroup>
        </form>
    )
}

export function SecuritySection({ me }: { me: SettingsMe }) {
    let passwordLine = (
        <span className="font-sans text-sm text-muted-foreground">
            Mật khẩu do chính bạn đặt ở trang mật khẩu.
        </span>
    )
    let passwordAction = "Đổi mật khẩu"
    if (me.hasPassword === false) {
        passwordLine = (
            <span className="font-sans text-sm text-muted-foreground">
                Tài khoản này đăng nhập bằng Google nên chưa có mật khẩu riêng — đặt một cái để
                đăng nhập được cả hai đường.
            </span>
        )
        passwordAction = "Đặt mật khẩu"
    }

    return (
        <FieldGroup>
            <Field>
                <FieldLabel htmlFor="settings-email">Email</FieldLabel>
                <div className="flex flex-wrap items-center gap-2">
                    <Input
                        id="settings-email"
                        value={me.email ?? ""}
                        placeholder="Chưa có email"
                        readOnly
                        disabled
                    />
                    {me.emailVerified ? (
                        <Badge variant="secondary">Đã xác thực</Badge>
                    ) : (
                        <Badge variant="outline">Chưa xác thực</Badge>
                    )}
                </div>
                <FieldDescription>
                    Email là tên đăng nhập và nơi nhận mã đặt lại mật khẩu. Muốn đổi, liên hệ ban tổ
                    chức.
                </FieldDescription>
            </Field>

            <Field>
                <FieldLabel>Mật khẩu</FieldLabel>
                {passwordLine}
                <div>
                    <Link to="/password" className={buttonVariants({ variant: "outline" })}>
                        {passwordAction}
                    </Link>
                </div>
                <FieldDescription>
                    Đặt hoặc đổi mật khẩu sẽ đăng xuất mọi thiết bị khác của bạn.
                </FieldDescription>
            </Field>
        </FieldGroup>
    )
}

export function DiscordSection({ me }: { me: SettingsMe }) {
    const save = useUpdateProfile()
    const current = me.discordId ?? ""
    const [draft, setDraft] = useState({ base: current, value: current })
    // Same rule as the profile block: the refetch is what proves the save.
    const [savedId, setSavedId] = useState<string | null>(null)

    if (draft.base !== current) setDraft({ base: current, value: current })

    const trimmed = draft.value.trim()
    let clientError: string | null = null
    if (trimmed.length > 0 && !DISCORD_PATTERN.test(trimmed)) {
        clientError = "Discord ID là 15–30 chữ số."
    }
    const dirty = trimmed !== current
    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!dirty || clientError !== null || save.isPending) return
        const value = trimmed.length === 0 ? null : trimmed
        save.mutate({ discordId: value }, { onSuccess: () => setSavedId(value ?? "") })
    }
    const serverError = errorTextOf(save.error, "Discord ID này đã thuộc về người khác.")
    const saved = savedId !== null && savedId === current

    return (
        <form onSubmit={submit} aria-busy={save.isPending}>
            <FieldGroup>
                <Field>
                    <FieldLabel htmlFor="settings-discord">Discord ID</FieldLabel>
                    <Input
                        id="settings-discord"
                        value={draft.value}
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="Chưa có Discord ID"
                        onChange={(event) => {
                            setSavedId(null)
                            setDraft({ base: draft.base, value: event.target.value })
                        }}
                    />
                    <FieldDescription>
                        Để ban tổ chức liên hệ bạn ngoài sàn đấu. Để trống nếu không dùng.
                    </FieldDescription>
                </Field>

                {clientError !== null && <FieldError>{clientError}</FieldError>}
                {serverError !== null && <FieldError>{serverError}</FieldError>}

                <div className="flex items-center gap-3">
                    <Button type="submit" disabled={!dirty || clientError !== null || save.isPending}>
                        {save.isPending ? "Đang lưu…" : "Lưu Discord"}
                    </Button>
                    {saved && (
                        <span role="status" className="font-sans text-sm text-muted-foreground">
                            Đã lưu Discord ID.
                        </span>
                    )}
                </div>
            </FieldGroup>
        </form>
    )
}
