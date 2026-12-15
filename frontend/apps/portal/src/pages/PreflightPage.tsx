import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router-dom"
import { ChevronRight, Check, RefreshCw, X } from "lucide-react"
import { api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import { buttonVariants } from "@shared/ui/button"
import { Button } from "@shared/ui/button"
import { Card, CardContent } from "@shared/ui/card"
import { EmptyState, ErrorPanel, ListSkeleton, Page, PageHeader } from "@/components/page"
import type { PreflightCheck, PreflightReport, PreflightSeat } from "@shared/wire/ops"

const crumbs = "flex items-center gap-1.5 text-sm text-muted-foreground"
const crumbLink =
    "rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"

const CHECK_LABELS: Record<string, string> = {
    database: "Cơ sở dữ liệu",
    storage: "Kho tệp (S3)",
    livekit: "LiveKit",
    discord: "Discord bot",
    questions: "Câu hỏi đã ráp",
    seats: "Thiết bị thí sinh",
}

function checkLabel(check: PreflightCheck): string {
    return CHECK_LABELS[check.key] ?? check.key
}

function timeOf(value: string | null): string {
    if (value === null) return "—"
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return "—"
    return date.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    })
}

function Mark({ ok }: { ok: boolean }) {
    return ok ? (
        <Check className="size-4 text-emerald-600" aria-label="đạt" />
    ) : (
        <X className="size-4 text-destructive" aria-label="không đạt" />
    )
}

function SeatFlag({ ok, label }: { ok: boolean; label: string }) {
    return (
        <span
            className={
                ok
                    ? "rounded-sm bg-emerald-600/10 px-1.5 py-0.5 text-xs text-emerald-700"
                    : "rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
            }
        >
            {label}
        </span>
    )
}

function ChecksCard({ checks }: { checks: PreflightCheck[] }) {
    return (
        <Card>
            <CardContent className="flex flex-col divide-y">
                {checks.map((check) => (
                    <div key={check.key} className="flex items-start gap-3 py-2 first:pt-0 last:pb-0">
                        <span className="mt-0.5">
                            <Mark ok={check.ok} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                            <span className="text-sm font-medium">
                                {checkLabel(check)}
                                {!check.required && (
                                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                                        không bắt buộc
                                    </span>
                                )}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                                {check.detail}
                            </span>
                        </span>
                    </div>
                ))}
            </CardContent>
        </Card>
    )
}

function SeatsCard({ seats }: { seats: PreflightSeat[] }) {
    if (seats.length === 0) {
        return (
            <Card>
                <CardContent className="text-sm text-muted-foreground">
                    Trận này chưa có thí sinh nào được xếp chỗ.
                </CardContent>
            </Card>
        )
    }
    return (
        <Card>
            <CardContent className="flex flex-col divide-y">
                {seats.map((seat) => (
                    <div key={seat.userId} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                        <span className="min-w-32 flex-1 text-sm font-medium">{seat.name}</span>
                        <SeatFlag ok={seat.connected} label="Đã vào phòng" />
                        <SeatFlag ok={seat.camera} label="Camera" />
                        <SeatFlag ok={seat.mic} label="Mic" />
                        <SeatFlag ok={seat.discordLinked} label="Discord" />
                        <SeatFlag ok={seat.voiceReportedOn} label="App báo mic" />
                        <span className="text-xs text-muted-foreground tabular-nums">
                            {timeOf(seat.lastEventAt)}
                        </span>
                    </div>
                ))}
            </CardContent>
        </Card>
    )
}

export function PreflightPage() {
    const { tournamentId, matchId } = useParams()
    const back = `/tournaments/${tournamentId}/matches/${matchId}`
    const query = useQuery({
        queryKey: ["preflight", matchId],
        queryFn: () =>
            api<PreflightReport>(
                `/portal/tournaments/${tournamentId}/matches/${matchId}/preflight`
            ),
        enabled: Boolean(tournamentId && matchId),
        refetchInterval: 5_000,
        staleTime: 0,
        retry: false,
    })

    return (
        <Page>
            <nav aria-label="Đường dẫn" className={crumbs}>
                <Link className={crumbLink} to="/">Giải đấu</Link>
                <ChevronRight className="size-3.5" aria-hidden />
                <Link className={crumbLink} to={back}>Trận đấu</Link>
                <ChevronRight className="size-3.5" aria-hidden />
                <span className="text-foreground">Kiểm tra</span>
            </nav>

            <PageHeader
                title="Kiểm tra trước giờ thi"
                description="Dịch vụ và thiết bị thí sinh trong phòng LiveKit."
                actions={
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void query.refetch()}
                        disabled={query.isFetching}
                    >
                        <RefreshCw className="size-4" aria-hidden /> Kiểm tra lại
                    </Button>
                }
            />

            {query.isPending && <ListSkeleton rows={3} />}
            {query.isError && <ErrorPanel message={errorMessage(query.error)} />}
            {query.data && (
                <>
                    <p
                        role="status"
                        className={
                            query.data.ok
                                ? "text-sm font-medium text-emerald-700"
                                : "text-sm font-medium text-destructive"
                        }
                    >
                        {query.data.ok
                            ? `Sẵn sàng lên sóng — cập nhật ${timeOf(query.data.at)}`
                            : `Còn thiếu điều kiện bắt buộc — cập nhật ${timeOf(query.data.at)}`}
                    </p>
                    <ChecksCard checks={query.data.checks} />
                    <SeatsCard seats={query.data.seats} />
                </>
            )}
            {!query.isPending && !query.data && !query.isError && (
                <EmptyState
                    icon={RefreshCw}
                    title="Chưa có kết quả"
                    description="Bấm Kiểm tra lại để chạy lại các phép kiểm."
                    action={
                        <Link to={back} className={buttonVariants({ variant: "link", size: "sm" })}>
                            Về trang trận đấu
                        </Link>
                    }
                />
            )}
        </Page>
    )
}
