import { Fragment } from "react"
import { ChevronDown, ChevronRight, Copy } from "lucide-react"
import { Button } from "@shared/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@shared/ui/table"
import type { AuditEventRow } from "@shared/wire/audit"
import { dateTimeFormat, shortId, type AuditRows } from "./model"

const DETAILS_PRE_CLASS = "max-h-64 overflow-auto rounded-md bg-muted/50 p-3 font-mono text-xs"

export function AuditEventTable({ rows, model }: { rows: AuditEventRow[]; model: AuditRows }) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead className="w-10" />
                    <TableHead className="w-44">Thời điểm</TableHead>
                    <TableHead>Hành động</TableHead>
                    <TableHead>Người thực hiện</TableHead>
                    <TableHead>Đối tượng</TableHead>
                    <TableHead className="w-24">Trận</TableHead>
                    <TableHead className="w-32">IP</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row) => {
                    const open = model.expandedIds.includes(row.id)
                    return (
                        <Fragment key={row.id}>
                            <TableRow>
                                <TableCell>
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-expanded={open}
                                        aria-label={open ? "Thu gọn sự kiện" : "Mở rộng sự kiện"}
                                        onClick={() => model.toggle(row.id)}
                                    >
                                        {open ? (
                                            <ChevronDown className="size-3.5" aria-hidden />
                                        ) : (
                                            <ChevronRight className="size-3.5" aria-hidden />
                                        )}
                                    </Button>
                                </TableCell>
                                <TableCell className="text-sm text-muted-foreground">
                                    {dateTimeFormat.format(new Date(row.createdAt))}
                                </TableCell>
                                <TableCell className="font-mono text-sm">{row.action}</TableCell>
                                <TableCell className="text-sm">{row.actorName ?? "—"}</TableCell>
                                <TableCell className="text-sm">{row.targetName ?? "—"}</TableCell>
                                <TableCell className="font-mono text-xs text-muted-foreground">
                                    {shortId(row.matchId)}
                                </TableCell>
                                <TableCell className="font-mono text-xs text-muted-foreground">
                                    {row.ip ?? "—"}
                                </TableCell>
                            </TableRow>
                            {open && (
                                <TableRow>
                                    <TableCell />
                                    <TableCell colSpan={6} className="whitespace-normal">
                                        <div className="grid gap-3 py-2">
                                            <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-3">
                                                <div className="flex gap-2">
                                                    <dt className="text-muted-foreground">ip</dt>
                                                    <dd className="font-mono">{row.ip ?? "—"}</dd>
                                                </div>
                                                <div className="flex gap-2">
                                                    <dt className="text-muted-foreground">actorId</dt>
                                                    <dd className="font-mono">{row.actorId ?? "—"}</dd>
                                                </div>
                                                <div className="flex gap-2">
                                                    <dt className="text-muted-foreground">targetId</dt>
                                                    <dd className="font-mono">{row.targetId ?? "—"}</dd>
                                                </div>
                                                <div className="flex gap-2">
                                                    <dt className="text-muted-foreground">matchId</dt>
                                                    <dd className="font-mono">{row.matchId ?? "—"}</dd>
                                                </div>
                                                <div className="col-span-2 flex gap-2 sm:col-span-1">
                                                    <dt className="text-muted-foreground">userAgent</dt>
                                                    <dd className="min-w-0 truncate">{row.userAgent ?? "—"}</dd>
                                                </div>
                                            </dl>
                                            <div className="grid gap-2">
                                                <pre className={DETAILS_PRE_CLASS}>
                                                    {JSON.stringify(row.details, null, 2)}
                                                </pre>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="w-fit"
                                                    onClick={() => model.copy(row)}
                                                >
                                                    <Copy className="size-3.5" aria-hidden />
                                                    {model.copiedId === row.id ? "Đã chép" : "Chép JSON"}
                                                </Button>
                                            </div>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )}
                        </Fragment>
                    )
                })}
            </TableBody>
        </Table>
    )
}
