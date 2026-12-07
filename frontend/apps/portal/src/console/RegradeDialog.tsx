import { useId, useMemo, useState } from "react"
import { COPY } from "@shared/deck/copy"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import { Input } from "@shared/ui/input"
import { Label } from "@shared/ui/label"
import { cn } from "cn"
import { MathText } from "@shared/ui/math-text"
import { regradeGroupsOf, type RegradeRow, type RegradeVerdict } from "./lib/regrade-rows"

export type { RegradeVerdict }

const VERDICT_OPTION: Array<{ value: RegradeVerdict; label: string }> = [
    { value: "CORRECT", label: COPY.correct },
    { value: "INCORRECT", label: COPY.wrong },
]

function storedVerdictText(verdict: RegradeVerdict | null): string {
    if (verdict === null) return "Chưa chấm"
    if (verdict === "CORRECT") return "Đã lưu: " + COPY.correct
    return "Đã lưu: " + COPY.wrong
}

function QuestionRow({
    row,
    selected,
    name,
    onPick,
}: {
    row: RegradeRow
    selected: boolean
    name: string
    onPick: () => void
}) {
    let pointsText = `${row.points ?? 0}đ`
    let pointsTitle = "Điểm thí sinh đang giữ ở câu này"
    if (!row.answered) {
        pointsText = "chưa trả lời"
        pointsTitle = "Chưa có câu trả lời — vẫn cộng/trừ điểm được"
    } else if (row.points === null) {
        pointsText = "chưa chấm"
        pointsTitle = "Đã trả lời nhưng chưa chấm — cộng/trừ điểm để chốt"
    }
    return (
        <label
            className={cn(
                "flex cursor-pointer items-start gap-3 border-b border-border/60 px-3 py-2 transition last:border-b-0",
                selected ? "bg-primary/5" : "hover:bg-muted",
            )}
        >
            <input
                type="radio"
                name={name}
                checked={selected}
                onChange={onPick}
                className="mt-1 shrink-0 accent-primary"
            />
            <span className="w-16 shrink-0 pt-px font-mono text-[11px] leading-5 text-muted-foreground">
                {row.code}
            </span>
            <span className="min-w-0 flex-1">
                <MathText className="line-clamp-2 block text-sm leading-snug" title={row.text} text={row.text} />
                {row.answer !== "" && (
                    <span
                        className="mt-0.5 block truncate text-xs text-muted-foreground"
                        title={row.answer}
                    >
                        Đáp án: {row.answer}
                    </span>
                )}
            </span>
            <span
                title={pointsTitle}
                className={cn(
                    "shrink-0 whitespace-nowrap pt-px text-xs font-semibold tabular-nums",
                    row.points === null ? "font-normal text-muted-foreground" : "text-foreground",
                )}
            >
                {pointsText}
            </span>
        </label>
    )
}

export function RegradeDialog({ playerName, rows, loading, loadError, pending, error, onCancel, onSubmit }: {
    playerName: string
    /** Every question of the match — the desk corrects points on questions nobody answered too. */
    rows: RegradeRow[]
    loading: boolean
    loadError: string | null
    pending: boolean
    error: string | null
    onCancel: () => void
    onSubmit: (questionId: string, delta: number, verdict?: RegradeVerdict) => void
}) {
    const formId = useId()
    const [questionId, setQuestionId] = useState<string | null>(null)
    const [delta, setDelta] = useState("")
    const [search, setSearch] = useState("")
    // One choice per question, so a question the operator visits twice keeps its pick.
    // No choice means the stored verdict rides the write unchanged.
    const [choices, setChoices] = useState<Record<string, RegradeVerdict>>({})

    const needle = search.trim().toLowerCase()
    const groups = useMemo(
        () =>
            regradeGroupsOf(
                rows.filter(
                    (row) =>
                        needle === "" ||
                        row.code.toLowerCase().includes(needle) ||
                        row.text.toLowerCase().includes(needle) ||
                        row.answer.toLowerCase().includes(needle),
                ),
            ),
        [rows, needle],
    )
    const shown = groups.reduce((total, group) => total + group.rows.length, 0)

    const parsed = Number.parseInt(delta, 10)
    const typed = delta.trim() !== ""
    // Rounds score in fives, so a correction does too: 3 points is a typo, not a finer award.
    const onGrid = Number.isInteger(parsed) && parsed % 5 === 0
    let deltaError: string | null = null
    if (typed && !onGrid) deltaError = "Điểm phải là bội số của 5 (−10, 0, 25…)"
    const verdictPicked = questionId !== null && choices[questionId] !== undefined
    // A zero delta only means something when it carries a verdict.
    const hasEffect = parsed !== 0 || verdictPicked
    const valid = questionId !== null && onGrid && hasEffect

    const storedVerdict = rows.find((row) => row.questionId === questionId)?.verdict ?? null
    let shownVerdict: RegradeVerdict | null = storedVerdict
    if (questionId !== null && choices[questionId] !== undefined) {
        shownVerdict = choices[questionId]
    }

    return (
        <Dialog open onOpenChange={(next) => { if (!next && !pending) onCancel() }}>
            <DialogContent
                showCloseButton={false}
                initialFocus={false}
                className="flex max-h-[85vh] w-full flex-col sm:max-w-2xl"
            >
                <DialogHeader>
                    <DialogTitle>Sửa điểm câu trả lời</DialogTitle>
                    <DialogDescription>
                        Thí sinh: <span className="font-medium text-foreground">{playerName}</span> — chọn câu rồi cộng/trừ điểm.
                    </DialogDescription>
                </DialogHeader>

                <form
                    id={formId}
                    className="flex min-h-0 flex-1 flex-col gap-3"
                    onSubmit={(event) => {
                        event.preventDefault()
                        if (!valid || questionId === null) return
                        onSubmit(questionId, parsed, choices[questionId])
                    }}
                >
                    <Input
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        // Enter belongs to the search here, not to the delta submit.
                        onKeyDown={(event) => {
                            if (event.key === "Enter") event.preventDefault()
                        }}
                        placeholder="Tìm theo mã, nội dung hoặc đáp án…"
                        aria-label="Tìm câu hỏi"
                    />

                    <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border">
                        {loading && (
                            <p role="status" className="py-6 text-center text-sm text-muted-foreground">
                                Đang tải câu hỏi của trận…
                            </p>
                        )}
                        {!loading && loadError !== null && (
                            <p role="alert" className="py-6 text-center text-sm text-destructive">
                                {loadError}
                            </p>
                        )}
                        {!loading && loadError === null && rows.length === 0 && (
                            <p className="py-6 text-center text-sm text-muted-foreground">
                                Trận này chưa có câu hỏi nào.
                            </p>
                        )}
                        {!loading && loadError === null && rows.length > 0 && shown === 0 && (
                            <p className="py-6 text-center text-sm text-muted-foreground">
                                Không tìm thấy câu phù hợp.
                            </p>
                        )}
                        {groups.map((group) => (
                            <section key={group.roundId}>
                                <h3 className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border/60 bg-popover px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    <span>{group.label}</span>
                                    <span className="font-normal tabular-nums">{group.rows.length} câu</span>
                                </h3>
                                {group.rows.map((row) => (
                                    <QuestionRow
                                        key={row.questionId}
                                        row={row}
                                        selected={row.questionId === questionId}
                                        name={`${formId}-question`}
                                        onPick={() => setQuestionId(row.questionId)}
                                    />
                                ))}
                            </section>
                        ))}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor={`${formId}-delta`}>Điểm (+/-)</Label>
                            <Input
                                id={`${formId}-delta`}
                                type="number"
                                inputMode="numeric"
                                step={5}
                                value={delta}
                                onChange={(event) => setDelta(event.target.value)}
                                placeholder="vd: 10 hoặc -10"
                                aria-invalid={deltaError !== null}
                                className="tabular-nums"
                            />
                            {deltaError !== null && (
                                <span className="text-xs text-destructive">{deltaError}</span>
                            )}
                        </div>
                        <div className="grid gap-1.5">
                            <Label id={`${formId}-verdict`}>Kết luận</Label>
                            {questionId === null && (
                                <span className="text-xs text-muted-foreground">
                                    Chọn một câu ở trên.
                                </span>
                            )}
                            {questionId !== null && (
                                <div
                                    role="group"
                                    aria-labelledby={`${formId}-verdict`}
                                    className="flex flex-wrap items-center gap-1.5"
                                >
                                    {VERDICT_OPTION.map((option) => {
                                        const active = shownVerdict === option.value
                                        return (
                                            <Button
                                                key={option.value}
                                                type="button"
                                                size="xs"
                                                variant={active ? "default" : "outline"}
                                                aria-pressed={active}
                                                disabled={pending}
                                                onClick={() =>
                                                    setChoices((was) => ({ ...was, [questionId]: option.value }))
                                                }
                                            >
                                                {option.label}
                                            </Button>
                                        )
                                    })}
                                    <span className="text-xs text-muted-foreground">
                                        {storedVerdictText(storedVerdict)}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                </form>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
                        Hủy
                    </Button>
                    <Button type="submit" form={formId} disabled={!valid || pending}>
                        {pending ? "Đang lưu…" : "Lưu"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
