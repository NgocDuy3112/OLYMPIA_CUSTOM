import { useQuery } from "@tanstack/react-query"
import { X } from "lucide-react"
import { cn } from "cn"
import { api } from "@shared/lib/api"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@shared/ui/dialog"
import { bucketLabel, bucketOf, dateFormat, hasChoiceFace, kindLabelOf } from "../model"
import { errorMessage } from "@shared/lib/error-text"
import type { BankQuestion } from "../model"
import { StatusBadge } from "./StatusBadge"
import { MathText } from "@shared/ui/math-text"

const SECTION_LABEL = "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"

export function InspectorDrawer({ row, onClose }: { row: BankQuestion | null; onClose: () => void }) {
    const usage = useQuery({
        queryKey: ["question-usage", row?.id ?? "none"],
        queryFn: () =>
            api<{
                items: Array<{
                    id: string
                    tournamentId: string
                    label: string
                    stageId: string
                    status: string
                }>
            }>(`/portal/questions/${row?.id ?? ""}/usage`),
        enabled: row !== null,
        staleTime: 15_000,
    })

    if (!row) return null

    const payload = row.payload as {
        options?: Array<{ id: string; text: string }>
        correctSet?: string[]
        acceptedAnswers?: string[]
        code?: string
    }
    const correct = new Set(payload.correctSet ?? [])
    const items = usage.data?.items ?? []
    const bucket = bucketLabel(bucketOf(row))
    const audienceVisible = Boolean(payload.acceptedAnswers)
    let usageText = `${items.length} trận`
    if (usage.isPending) usageText = "…"

    return (
        <Dialog open onOpenChange={(next) => { if (!next) onClose() }}>
            <DialogContent
                showCloseButton={false}
                className="inset-y-0 right-0 left-auto top-0 flex h-full w-full max-w-md translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-l bg-card p-0 sm:max-w-md"
            >
                <header className="flex items-start justify-between gap-3 border-b px-5 py-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{kindLabelOf(row)}</Badge>
                        {hasChoiceFace(row) && <Badge variant="secondary">mặt lựa chọn</Badge>}
                        <StatusBadge status={row.status} />
                        {bucket && <Badge variant="secondary">{bucket}</Badge>}
                    </div>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        className="-mt-1 -mr-1 shrink-0"
                        aria-label="Đóng"
                        title="Đóng"
                        onClick={onClose}
                    >
                        <X className="size-4" />
                    </Button>
                </header>

                <div className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
                    <DialogTitle className="text-base leading-snug font-semibold break-words">
                        <MathText text={row.questionText} />
                    </DialogTitle>
                    <p className="mt-1 text-xs text-muted-foreground">
                        Cập nhật {dateFormat.format(new Date(row.updatedAt))}
                    </p>

                    <div className="mt-5 grid min-w-0 gap-5 text-sm">
                        {payload.options && payload.options.length > 0 && (
                            <section className="grid min-w-0 gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className={SECTION_LABEL}>Lựa chọn</span>
                                    {audienceVisible && (
                                        <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">
                                            Khán giả thấy
                                        </Badge>
                                    )}
                                </div>
                                <ul className="grid min-w-0 gap-1.5">
                                    {payload.options.map((option, index) => {
                                        const isCorrect = correct.has(option.id)
                                        return (
                                            <li
                                                key={option.id}
                                                className={cn(
                                                    "flex min-w-0 items-start gap-2.5 rounded-lg border px-3 py-2",
                                                    isCorrect && "border-primary/40 bg-primary/5"
                                                )}
                                            >
                                                <span
                                                    className={cn(
                                                        "mt-px shrink-0 text-xs font-semibold text-muted-foreground tabular-nums",
                                                        isCorrect && "text-primary"
                                                    )}
                                                >
                                                    {String.fromCharCode(65 + index)}
                                                </span>
                                                <MathText
                                                    className="line-clamp-3 min-w-0 flex-1 leading-relaxed break-words"
                                                    title={option.text}
                                                    text={option.text}
                                                />
                                                {isCorrect && (
                                                    <span
                                                        className="shrink-0 text-xs font-medium text-primary"
                                                        aria-label="Đáp án đúng"
                                                    >
                                                        ✓
                                                    </span>
                                                )}
                                            </li>
                                        )
                                    })}
                                </ul>
                            </section>
                        )}

                        {payload.acceptedAnswers && payload.acceptedAnswers.length > 0 && (
                            <section className="grid min-w-0 gap-1.5">
                                <span className={SECTION_LABEL}>Đáp án chấp nhận</span>
                                <ul className="grid min-w-0 list-outside list-disc gap-1 pl-5">
                                    {payload.acceptedAnswers.map((answer) => (
                                        <li key={answer} className="leading-relaxed break-words">
                                            <MathText text={answer} />
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        {payload.code !== undefined && (
                            <section className="grid min-w-0 gap-1.5">
                                <span className={SECTION_LABEL}>Keyword (bí mật)</span>
                                <p className="min-w-0 rounded-lg border bg-muted/40 px-3 py-2 font-mono text-xs break-all">
                                    {payload.code}
                                </p>
                            </section>
                        )}

                        <section className="grid min-w-0 gap-2 border-t pt-4">
                            <span className={SECTION_LABEL}>Đang dùng trong {usageText}</span>
                            {usage.isError && (
                                <p className="text-xs break-words text-destructive">
                                    {errorMessage(usage.error)}
                                </p>
                            )}
                            {!usage.isPending && !usage.isError && items.length === 0 && (
                                <p className="text-xs text-muted-foreground">Chưa vào trận nào.</p>
                            )}
                            <ul className="grid min-w-0 gap-1.5">
                                {items.map((match) => (
                                    <li key={match.id} className="min-w-0">
                                        <a
                                            className="text-sm break-words underline-offset-2 hover:underline"
                                            href={`/tournaments/${match.tournamentId}/matches/${match.id}`}
                                        >
                                            {match.label}
                                        </a>
                                        <span className="flex flex-wrap gap-x-1.5 text-xs text-muted-foreground">
                                            <span>· {match.stageId}</span>
                                            <span>· {match.status}</span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                            {items.length >= 20 && (
                                <p className="text-xs text-muted-foreground">Chỉ hiện 20 trận gần nhất.</p>
                            )}
                        </section>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}
