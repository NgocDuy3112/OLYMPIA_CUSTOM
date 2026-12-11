import { useQuery } from "@tanstack/react-query"
import { Lightbulb } from "lucide-react"
import { cn } from "cn"
import { api } from "@shared/lib/api"
import { Button } from "@shared/ui/button"
import { Card } from "@shared/ui/card"
import { HINT_MAX, answerSummary, dateFormat } from "../model"
import { errorMessage } from "@shared/lib/error-text"
import type { BankQuestion, Paged, Status } from "../model"
import { PreviewText } from "./PreviewText"
import { SelectBox } from "./SelectBox"
import { RowActions } from "./RowActions"
import { StatusBadge } from "./StatusBadge"
import { MathText } from "@shared/ui/math-text"

export function KeywordSetCard({
    row,
    selected,
    onToggleSelect,
    isAdmin,
    busy,
    flash,
    onEdit,
    onPreview,
    onTransition,
    onDelete,
    onAdded,
    onAddHint,
}: {
    row: BankQuestion
    selected: Map<string, BankQuestion>
    onToggleSelect: (row: BankQuestion) => void
    isAdmin: boolean
    busy: boolean
    flash: { id: string; message: string } | null
    onEdit: (row: BankQuestion) => void
    onPreview: (row: BankQuestion) => void
    onTransition: (row: BankQuestion, to: Status) => void
    onDelete: (row: BankQuestion) => void
    onAdded: (row: BankQuestion) => void
    onAddHint: (keywordId: string, openDialog?: boolean) => void
}) {
    const payload = row.payload as { code?: string }

    const hintParams = new URLSearchParams({ kind: "TEXT", keywordId: row.id, limit: "100", offset: "0" })
    const hints = useQuery({
        queryKey: ["keyword-hints", row.id],
        queryFn: () => api<Paged>(`/portal/questions?${hintParams.toString()}`),
        staleTime: 15_000,
    })

    const hintRows = [...(hints.data?.items ?? [])].sort((a, b) =>
        a.questionText.localeCompare(b.questionText, "vi", {
            numeric: true,
            sensitivity: "base",
        })
    )
    const shown = hintRows.slice(0, HINT_MAX)
    const overLimit = hintRows.length > HINT_MAX
    const published = hintRows.filter((hint) => hint.status === "PUBLISHED").length

    return (
        <Card className={selected.has(row.id) ? "bg-primary/5 ring-primary/40" : undefined}>
            {
}
            <div className="flex items-center gap-3 px-5 py-4">
                <SelectBox row={row} selected={selected} onToggle={onToggleSelect} />
                <button
                    type="button"
                    onClick={() => onPreview(row)}
                    title="Xem trước câu hỏi này"
                    className="min-w-0 rounded-sm break-all text-left text-base font-semibold outline-none hover:opacity-80 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                    {payload.code || "(chưa có bộ từ khoá)"}
                </button>
            </div>


            <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-5 py-3">
                <StatusBadge status={row.status} />
                <span className="text-sm text-muted-foreground">{dateFormat.format(new Date(row.updatedAt))}</span>
                <div className="ml-auto">
                    <RowActions
                        row={row}
                        isAdmin={isAdmin}
                        busy={busy}
                        onEdit={onEdit}
                        onTransition={onTransition}
                        onDelete={onDelete}
                        onAdded={onAdded}
                    />
                </div>
            </div>
            {flash?.id === row.id && (
                <span role="alert" className="block px-5 pt-2 text-xs text-destructive">{flash.message}</span>
            )}

            <div className="grid gap-3 p-5">
                <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Gợi ý</span>
                    <span className="text-sm font-semibold">
                        {hintRows.length}
                        <span className="font-normal text-muted-foreground"> / {HINT_MAX}</span>
                        {published !== hintRows.length && (
                            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                {published} đã đăng
                            </span>
                        )}
                    </span>
                </div>


                {hints.isPending && (
                    <p className="text-sm text-muted-foreground">Đang tải gợi ý…</p>
                )}
                {hints.isError && (
                    <p role="alert" className="text-sm text-destructive">{errorMessage(hints.error)}</p>
                )}


                {shown.length > 0 && (
                    <ol className="grid min-w-0 gap-1.5">
                        {shown.map((hint, index) => {
                            const answer = answerSummary(hint)
                            let hintAnswerCls = "text-muted-foreground"
                            if (answer) {
                                if (answer.includes("⚠")) hintAnswerCls = "text-destructive"
                            }
                            return (
                                <li key={hint.id} className="min-w-0 rounded-lg border bg-background/60 px-3 py-2">
                                    <div className="flex min-w-0 items-center gap-2 text-sm">
                                        <SelectBox row={hint} selected={selected} onToggle={onToggleSelect} />
                                        <span className="w-5 shrink-0 text-muted-foreground">{index + 1}.</span>
                                        <PreviewText row={hint} onPreview={onPreview} className="min-w-0 flex-1 truncate font-medium" />
                                        <div className="ml-auto flex shrink-0 items-center gap-1.5">
                                            <StatusBadge status={hint.status} />
                                            <RowActions
                                                row={hint}
                                                isAdmin={isAdmin}
                                                busy={busy}
                                                onEdit={onEdit}
                                                onTransition={onTransition}
                                                onDelete={onDelete}
                                                onAdded={onAdded}
                                            />
                                        </div>
                                    </div>
                                    {answer && (
                                        <MathText
                                            className={cn(
                                                "mt-1 block truncate pl-7 text-xs",
                                                hintAnswerCls
                                            )}
                                            title={answer}
                                            text={answer}
                                        />
                                    )}
                                    {flash?.id === hint.id && (
                                        <span role="alert" className="mt-0.5 block pl-7 text-xs text-destructive">
                                            {flash.message}
                                        </span>
                                    )}
                                </li>
                            )
                        })}
                    </ol>
                )}

                {overLimit && (
                    <p className="text-xs text-destructive">
                        ⚠ Bộ này có {hintRows.length} gợi ý — tối đa là {HINT_MAX}.{" "}
                        {hintRows.length - HINT_MAX} gợi ý thừa đang bị ẩn. Chuyển hoặc xoá bớt.
                    </p>
                )}


                <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                        variant="outline"
                        size="sm"
                        aria-label="Thêm gợi ý"
                        title="Thêm gợi ý"
                        disabled={hints.isPending || hintRows.length >= HINT_MAX}
                        onClick={() => onAddHint(row.id)}
                    >
                        <Lightbulb className="size-3.5" aria-hidden />
                    </Button>
                </div>
            </div>
        </Card>
    )
}
