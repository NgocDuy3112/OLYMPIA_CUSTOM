import type { ReactNode } from "react"
import { useState } from "react"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import { Input } from "@shared/ui/input"
import { useEnrolled, useMatchResults, useSetMatchResults, useTransitionMatch } from "@/lib/tournament"
import type { MatchSummary } from "@/lib/tournament"


export function StandardMatchControl({
    tournamentId,
    match,
}: {
    tournamentId: string
    match: MatchSummary
}) {
    const enrolled = useEnrolled(tournamentId)
    const transition = useTransitionMatch(tournamentId)
    const save = useSetMatchResults(tournamentId)
    const finished = match.status === "FINISHED"
    const stored = useMatchResults(tournamentId, match.id, finished)
    const [scores, setScores] = useState<Record<string, string>>({})
    const [correcting, setCorrecting] = useState(false)

    const storedScores = new Map(
        (stored.data?.items ?? []).map((row) => [row.userId, String(row.totalScore)])
    )
    const valueOf = (userId: string) => scores[userId] ?? storedScores.get(userId) ?? ""

    const names = new Map(
        (enrolled.data?.items ?? []).map((row) => [row.userId, row.displayName])
    )
    const seated = match.players.map((seat) => ({ id: seat.userId, seed: seat.seed }))

    let transitionError: string | null = null
    if (transition.isError) transitionError = transition.error.message
    let saveError: string | null = null
    if (save.isError) saveError = save.error.message
    let startLabel = "Bắt đầu trận ▶"
    if (transition.isPending) startLabel = "Đang bắt đầu…"
    let saveLabel = "Lưu kết quả"
    if (save.isPending) saveLabel = "Đang lưu…"
    if (save.isSuccess) saveLabel = "Đã lưu"

    const submitResults = () => {
        save.mutate({
            matchId: match.id,
            totals: seated.map((player) => ({
                userId: player.id,
                score: Number(valueOf(player.id) || 0),
            })),
        }, {
            onSuccess: () => {
                setCorrecting(false)
                setScores({})
            },
        })
    }

    const when = match.scheduledAt === null
        ? "chưa xếp giờ"
        : new Date(match.scheduledAt).toLocaleString("vi-VN", {
            day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
        })

    let resultSlot: ReactNode = (
        <>
            <p className="text-sm font-semibold">Nhập kết quả</p>
            <p className="mb-3 mt-1 text-sm text-muted-foreground">
                Tổng điểm cuối cùng của từng thí sinh. Lưu để chốt điểm — rồi về sảnh
                bấm Kết thúc trận đấu để cập nhật bảng xếp hạng.
            </p>
            <div className="flex flex-col gap-3">
                {seated.map((player) => (
                    <label key={player.id} className="flex items-center gap-3 text-sm">
                        <span className="w-40 truncate">{names.get(player.id) ?? player.id}</span>
                        <Input
                            type="number"
                            inputMode="numeric"
                            className="w-28"
                            value={valueOf(player.id)}
                            placeholder="0"
                            onChange={(event) =>
                                setScores((state) => ({ ...state, [player.id]: event.target.value }))
                            }
                            aria-label={`Điểm của ${names.get(player.id) ?? player.id}`}
                        />
                    </label>
                ))}
            </div>
            {saveError && <p role="alert" className="mt-3 text-sm text-destructive">{saveError}</p>}
            <div className="mt-4 flex justify-end">
                <Button onClick={submitResults} disabled={save.isPending || seated.length === 0}>
                    {saveLabel}
                </Button>
            </div>
        </>
    )
    if (finished && !correcting) {
        resultSlot = (
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                    <Badge variant="secondary" className="mr-2">Đã kết thúc</Badge>
                    Kết quả đã được ghi nhận — bảng xếp hạng và bracket đọc từ đây.
                </p>
                <Button variant="outline" size="sm" onClick={() => setCorrecting(true)}>
                    Sửa kết quả
                </Button>
            </div>
        )
    }
    if (finished && correcting) {
        resultSlot = (
            <>
                <p className="text-sm font-semibold">Sửa kết quả trận</p>
                <p className="mb-3 mt-1 text-sm text-muted-foreground">
                    Trận đã kết thúc. Sửa điểm tổng của từng thí sinh, lưu lại là bảng xếp hạng
                    và bracket được tính lại từ con số mới — thao tác này ghi vào nhật ký trận.
                </p>
                <div className="flex flex-col gap-3">
                    {seated.map((player) => (
                        <label key={player.id} className="flex items-center gap-3 text-sm">
                            <span className="w-40 truncate">{names.get(player.id) ?? player.id}</span>
                            <Input
                                type="number"
                                inputMode="numeric"
                                className="w-28"
                                value={valueOf(player.id)}
                                placeholder="0"
                                onChange={(event) =>
                                    setScores((state) => ({ ...state, [player.id]: event.target.value }))
                                }
                                aria-label={`Điểm của ${names.get(player.id) ?? player.id}`}
                            />
                        </label>
                    ))}
                </div>
                {saveError && <p role="alert" className="mt-3 text-sm text-destructive">{saveError}</p>}
                <div className="mt-4 flex justify-end gap-2">
                    <Button
                        variant="ghost"
                        onClick={() => {
                            setCorrecting(false)
                            setScores({})
                        }}
                    >
                        Hủy
                    </Button>
                    <Button onClick={submitResults} disabled={save.isPending || seated.length === 0}>
                        {save.isPending ? "Đang lưu…" : "Lưu kết quả mới"}
                    </Button>
                </div>
            </>
        )
    }

    return (
        <section className="rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
                <span>{match.stageId}</span>
                <span aria-hidden="true">·</span>
                <span>Ghế {match.slot ?? "—"}</span>
                <span aria-hidden="true">·</span>
                <span>{when}</span>
            </div>

            {match.status === "UPCOMING" && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-col gap-1">
                        <p className="text-sm font-semibold">Sẵn sàng bắt đầu?</p>
                        <p className="text-sm text-muted-foreground">
                            Bắt đầu chuyển trận sang LIVE — socket live mở cho thí sinh của trận.
                            Sau khi trận xong, nhập kết quả bên dưới để chốt điểm.
                        </p>
                        <div className="mt-1 flex flex-wrap gap-2">
                            <AssembledChip
                                label="Khởi động Riêng"
                                count={countQuestions(match, "khoi-dong", "phase1")}
                            />
                            <AssembledChip
                                label="Khởi động Chung"
                                count={countQuestions(match, "khoi-dong", "phase2")}
                            />
                            <AssembledChip label="Bứt phá" count={countQuestions(match, "but-pha")} />
                            <AssembledChip label="Giải mã" count={countQuestions(match, "giai-ma")} />
                            <AssembledChip label="Về đích" count={countQuestions(match, "ve-dich")} />
                        </div>
                    </div>
                    <Button
                        onClick={() => transition.mutate({ matchId: match.id, status: "LIVE" })}
                        disabled={transition.isPending}
                    >
                        {startLabel}
                    </Button>
                </div>
            )}

            {match.status === "LIVE" && (
                <p className="mt-4 text-sm text-muted-foreground">
                    <Badge variant="destructive" className="mr-2">Trực tiếp</Badge>
                    Phần chơi chạy qua socket live — nhập điểm bên dưới khi trận xong.
                </p>
            )}

            {transitionError && (
                <p role="alert" className="mt-3 text-sm text-destructive">{transitionError}</p>
            )}

            <hr className="my-4" />

            {resultSlot}
        </section>
    )
}



function countQuestions(match: MatchSummary, roundId: string, turnId?: string): number {
    const rows = match.questions as Array<{ roundId?: string; turnId?: string }> | null
    return (rows ?? []).filter(
        (row) => row.roundId === roundId && (turnId === undefined || row.turnId === turnId),
    ).length
}

function AssembledChip({ label, count }: { label: string; count: number }) {
    return (
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
            {label}: <b className="tabular-nums text-foreground">{count}</b>
        </span>
    )
}

export function StatusBadge({ status }: { status: MatchSummary["status"] }) {
    if (status === "LIVE") return <Badge variant="destructive">Trực tiếp</Badge>
    if (status === "FINISHED") return <Badge variant="secondary">Đã kết thúc</Badge>
    return <Badge variant="outline">Sắp diễn ra</Badge>
}
