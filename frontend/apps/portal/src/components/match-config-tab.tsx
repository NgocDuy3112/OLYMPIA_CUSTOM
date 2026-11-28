import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { Button } from "@shared/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@shared/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@shared/ui/field"
import { Input } from "@shared/ui/input"
import { ErrorPanel, ListSkeleton } from "@/components/page"
import type { MatchDetail, MatchDiscord } from "@shared/wire/tournament"

const MATCH_DETAIL_KEY = "match-detail"
const SNOWFLAKE = /^[0-9]{15,30}$/

const CHANNELS: { key: keyof MatchDiscord; label: string; hint: string }[] = [
    {
        key: "announcementChannelId",
        label: "Kênh thông báo",
        hint: "Nơi bot đăng thông báo trận — nút \"Gửi thông báo\" bên dưới dùng kênh này.",
    },
    { key: "lobbyChannelId", label: "Kênh sảnh chờ", hint: "Voice/text chờ trước giờ thi đấu." },
    { key: "boothChannelId", label: "Kênh phòng thi", hint: "Voice của khu vực thi đấu." },
]

/** `matches.discord` + `scheduled_at` for one match (config combo: env credentials + match channels). */
function useMatchDetail(tournamentId: string, matchId: string) {
    return useQuery({
        queryKey: [MATCH_DETAIL_KEY, tournamentId, matchId],
        queryFn: () => api<MatchDetail>(`/portal/tournaments/${tournamentId}/matches/${matchId}`),
    })
}

function useUpdateMatchConfig(tournamentId: string, matchId: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (body: { scheduledAt: string | null; discord: MatchDiscord }) =>
            api<MatchDetail>(`/portal/tournaments/${tournamentId}/matches/${matchId}`, {
                method: "PATCH",
                body: JSON.stringify(body),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [MATCH_DETAIL_KEY, tournamentId, matchId] })
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
        },
    })
}

/**
 * Q1: the announcement is a button, not a background job — the operator decides when the
 * message goes out. The server has already refused the cases it can spot (no channel, no bot),
 * but the button is disabled for the one it can see: an empty announcement channel.
 */
function useAnnounceMatch(tournamentId: string, matchId: string) {
    return useMutation({
        mutationFn: () =>
            api<{ channelId: string; messageId: string; content: string; scheduledAt: string | null }>(
                `/portal/tournaments/${tournamentId}/matches/${matchId}/announce`,
                { method: "POST" }
            ),
    })
}

/** `datetime-local` wants `YYYY-MM-DDTHH:mm` in the operator's zone; the API stores UTC. */
function localInputValue(iso: string | null): string {
    if (iso === null) return ""
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ""
    const pad = (part: number) => String(part).padStart(2, "0")
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * The form is its own component, keyed by `updatedAt`: a saved (or refetched) match remounts
 * it with fresh initial state, so the fields never need an effect to sync with the query.
 */
function MatchConfigForm({ tournamentId, matchId, detail }: {
    tournamentId: string
    matchId: string
    detail: MatchDetail
}) {
    const update = useUpdateMatchConfig(tournamentId, matchId)
    const announce = useAnnounceMatch(tournamentId, matchId)
    const [scheduled, setScheduled] = useState(() => localInputValue(detail.scheduledAt))
    const [channels, setChannels] = useState<Record<string, string>>(() => ({
        announcementChannelId: detail.discord?.announcementChannelId ?? "",
        lobbyChannelId: detail.discord?.lobbyChannelId ?? "",
        boothChannelId: detail.discord?.boothChannelId ?? "",
    }))
    const [error, setError] = useState<string | null>(null)
    const [announced, setAnnounced] = useState<string | null>(null)

    // Q2: the clock and the Discord channels stay editable while the match runs — they do not
    // shape the competition. Only a finished match is closed for good.
    const locked = detail.status === "FINISHED"
    const announcementChannel = channels.announcementChannelId || ""

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (update.isPending) return

        const bad = CHANNELS.filter((field) => {
            const value = channels[field.key] ?? ""
            return value.length > 0 && !SNOWFLAKE.test(value)
        })
        if (bad.length > 0) {
            setError(`ID Discord phải là 15-30 chữ số: ${bad.map((field) => field.label).join(", ")}.`)
            return
        }
        setError(null)
        setAnnounced(null)

        // BACKLOG #24: an empty clock is a real answer, not a missing one — it clears the schedule.
        update.mutate({
            // The API stores UTC; the input speaks the operator's wall clock.
            scheduledAt: scheduled ? new Date(scheduled).toISOString() : null,
            discord: {
                announcementChannelId: channels.announcementChannelId || null,
                lobbyChannelId: channels.lobbyChannelId || null,
                boothChannelId: channels.boothChannelId || null,
            },
        })
    }

    let saved: string | null = null
    if (update.isSuccess) saved = "Đã lưu cấu hình trận."

    return (
        <Card>
            <CardHeader>
                <CardTitle>Ngày giờ &amp; Discord</CardTitle>
                <CardDescription>
                    Giờ trận dùng cho lịch và cho thông báo Discord. Kênh Discord áp cho bot của
                    server; đổi giờ/kênh được cả khi trận đang LIVE, chỉ khoá khi đã FINISHED.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form onSubmit={submit} aria-busy={update.isPending}>
                    <FieldGroup>
                        <Field>
                            <FieldLabel htmlFor="match-scheduled-at">Ngày giờ diễn ra trận</FieldLabel>
                            <Input
                                id="match-scheduled-at"
                                type="datetime-local"
                                disabled={locked}
                                value={scheduled}
                                onChange={(event) => setScheduled(event.target.value)}
                            />
                            <FieldDescription>
                                Giờ địa phương của bạn; lưu dưới dạng UTC. Để trống nghĩa là trận
                                chưa xếp lịch.
                            </FieldDescription>
                        </Field>

                        {CHANNELS.map((field) => (
                            <Field key={field.key}>
                                <FieldLabel htmlFor={`match-${field.key}`}>{field.label}</FieldLabel>
                                <Input
                                    id={`match-${field.key}`}
                                    inputMode="numeric"
                                    disabled={locked}
                                    placeholder="123456789012345678"
                                    value={channels[field.key] ?? ""}
                                    onChange={(event) =>
                                        setChannels((prev) => ({ ...prev, [field.key]: event.target.value }))
                                    }
                                />
                                <FieldDescription>{field.hint}</FieldDescription>
                            </Field>
                        ))}

                        <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
                            <span className="text-sm font-medium">Thông báo Discord</span>
                            <FieldDescription>
                                Gửi một tin nhắn vào kênh thông báo: tên trận, kèm giờ diễn ra nếu đã
                                xếp lịch.
                            </FieldDescription>
                            <Button
                                type="button"
                                variant="outline"
                                disabled={!announcementChannel || announce.isPending || locked}
                                onClick={() =>
                                    announce.mutate(undefined, {
                                        onSuccess: (sent) => {
                                            setError(null)
                                            setAnnounced(
                                                sent.scheduledAt === null
                                                    ? "Đã gửi thông báo (trận chưa xếp giờ)."
                                                    : "Đã gửi thông báo."
                                            )
                                        },
                                    })
                                }
                            >
                                {announce.isPending ? "Đang gửi…" : "Gửi thông báo"}
                            </Button>
                            {!announcementChannel && (
                                <FieldDescription>
                                    Điền và lưu "Kênh thông báo" trước khi gửi.
                                </FieldDescription>
                            )}
                            {announce.isError && (
                                <p role="alert" className="text-sm text-destructive">
                                    {announce.error.message}
                                </p>
                            )}
                            {announced && (
                                <p role="status" className="text-sm text-muted-foreground">
                                    {announced}
                                </p>
                            )}
                        </div>

                        {error && <FieldError>{error}</FieldError>}
                        {update.isError && !error && <FieldError>{update.error.message}</FieldError>}
                        {saved && (
                            <p role="status" className="font-sans text-sm text-muted-foreground">
                                {saved}
                            </p>
                        )}

                        <Button type="submit" disabled={locked || update.isPending}>
                            {update.isPending ? "Đang lưu…" : "Lưu cấu hình"}
                        </Button>
                        {locked && (
                            <FieldDescription>
                                Trận đã {detail.status} — không sửa được cấu hình nữa.
                            </FieldDescription>
                        )}
                    </FieldGroup>
                </form>
            </CardContent>
        </Card>
    )
}

export function MatchConfigTab({ tournamentId, matchId }: { tournamentId: string; matchId: string }) {
    const detail = useMatchDetail(tournamentId, matchId)

    if (detail.isPending) return <ListSkeleton rows={4} />
    if (detail.isError) return <ErrorPanel message={detail.error.message} />
    if (!detail.data) return <ErrorPanel message="Không tải được cấu hình trận." />

    return (
        <MatchConfigForm
            key={detail.data.updatedAt}
            tournamentId={tournamentId}
            matchId={matchId}
            detail={detail.data}
        />
    )
}
