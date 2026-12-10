import { cn } from "cn"
import { Badge } from "@shared/ui/badge"
import { Card, CardContent } from "@shared/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@shared/ui/table"
import { answerSummary, dateFormat, hasChoiceFace, kindLabelOf } from "../model"
import type { BankQuestion, Status } from "../model"
import { PreviewText } from "./PreviewText"
import { SelectAllBox, SelectBox } from "./SelectBox"
import { RowActions } from "./RowActions"
import { StatusBadge } from "./StatusBadge"
import { QuestionUsageCell } from "./QuestionUsageCell"
import { MathText } from "@shared/ui/math-text"
import { cardTable } from "@/pages/table-frame"

export function QuestionTable({
    rows,
    showKind,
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
}: {
    rows: BankQuestion[]
    showKind: boolean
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
}) {
    return (
        <Card>
            <CardContent className={cardTable}>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-8">
                                <SelectAllBox rows={rows} selected={selected} onToggle={onToggleSelect} />
                            </TableHead>
                            <TableHead>Câu hỏi</TableHead>
                            {showKind && <TableHead className="w-20">Loại</TableHead>}
                            <TableHead className="w-28">Trạng thái</TableHead>
                            <TableHead className="w-40">Trận đã gán</TableHead>
                            <TableHead className="w-28">Cập nhật</TableHead>
                            <TableHead className="w-72 text-right">Thao tác</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((row) => {
                            const answer = answerSummary(row)
                            let answerCls = "text-muted-foreground"
                            if (answer) {
                                if (answer.includes("⚠")) answerCls = "text-destructive"
                            }
                            return (
                                <TableRow
                                    key={row.id}
                                    data-state={selected.has(row.id) ? "selected" : undefined}
                                >
                                    <TableCell>
                                        <SelectBox
                                            row={row}
                                            selected={selected}
                                            onToggle={onToggleSelect}
                                        />
                                    </TableCell>
                                    <TableCell className="max-w-md">
                                        <span className="block truncate font-medium" title={row.questionText}>
                                            <PreviewText row={row} onPreview={onPreview} className="font-medium" />
                                        </span>
                                        {answer && (
                                            <MathText
                                                className={cn("block truncate text-xs", answerCls)}
                                                title={answer}
                                                text={answer}
                                            />
                                        )}
                                        {flash?.id === row.id && (
                                            <span role="alert" className="block text-xs text-destructive">{flash.message}</span>
                                        )}
                                    </TableCell>
                                    {showKind && (
                                        <TableCell>
                                            <span className="flex flex-wrap items-center gap-1">
                                                <Badge variant="outline">{kindLabelOf(row)}</Badge>
                                                {hasChoiceFace(row) && (
                                                    <Badge
                                                        variant="secondary"
                                                        title="Khán giả thấy câu này dưới dạng các lựa chọn"
                                                    >
                                                        mặt lựa chọn
                                                    </Badge>
                                                )}
                                            </span>
                                        </TableCell>
                                    )}
                                    <TableCell><StatusBadge status={row.status} /></TableCell>
                                    <TableCell><QuestionUsageCell matches={row.assignedMatches} /></TableCell>
                                    <TableCell className="text-sm text-muted-foreground">
                                        {dateFormat.format(new Date(row.updatedAt))}
                                    </TableCell>
                                    <TableCell>
                                        <RowActions
                                            row={row}
                                            isAdmin={isAdmin}
                                            busy={busy}
                                            onEdit={onEdit}
                                            onTransition={onTransition}
                                            onDelete={onDelete}
                                            onAdded={onAdded}
                                        />
                                    </TableCell>
                                </TableRow>
                            )
                        })}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    )
}
