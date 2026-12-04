import { Pencil, Trash2 } from "lucide-react"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@shared/ui/table"
import { dateFormat, type Operator } from "./model"

export function OperatorsTable({
    operators,
    meId,
    busy,
    onEdit,
    onDelete,
}: {
    operators: Operator[]
    meId: string | null
    busy: boolean
    onEdit: (operator: Operator) => void
    onDelete: (operator: Operator) => void
}) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Tên đăng nhập</TableHead>
                    <TableHead>Tên hiển thị</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead className="w-28">Vai trò</TableHead>
                    <TableHead className="w-32">Ngày tạo</TableHead>
                    <TableHead className="w-28">Trạng thái</TableHead>
                    <TableHead className="w-28 text-right">Thao tác</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {operators.map((operator) => {
                    let roleVariant: "default" | "outline" = "outline"
                    if (operator.role === "ADMIN") roleVariant = "default"
                    let statusText = "Đang hoạt động"
                    let statusVariant: "default" | "secondary" | "outline" = "outline"
                    if (operator.disabledAt) {
                        statusText = "Đã khoá"
                        statusVariant = "secondary"
                    }
                    return (
                        <TableRow key={operator.id}>
                            <TableCell className="font-mono text-sm">{operator.username}</TableCell>
                            <TableCell className="font-medium">{operator.displayName}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                                {operator.email ?? "—"}
                            </TableCell>
                            <TableCell>
                                <Badge variant={roleVariant}>{operator.role}</Badge>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                                {dateFormat.format(new Date(operator.createdAt))}
                            </TableCell>
                            <TableCell>
                                <Badge variant={statusVariant}>{statusText}</Badge>
                            </TableCell>
                            <TableCell>
                                {operator.role === "OPERATOR" && (
                                    <div className="flex items-center justify-end gap-1">
                                        <Button
                                            size="icon-sm"
                                            variant="ghost"
                                            aria-label={`Sửa ${operator.username}`}
                                            title="Sửa tên đăng nhập / tên hiển thị / email"
                                            disabled={busy}
                                            onClick={() => onEdit(operator)}
                                        >
                                            <Pencil className="size-3.5" aria-hidden />
                                        </Button>
                                        <Button
                                            size="icon-sm"
                                            variant="ghost"
                                            className="text-destructive"
                                            aria-label={`Xoá ${operator.username}`}
                                            title={
                                                operator.id === meId
                                                    ? "Không xoá được tài khoản đang đăng nhập"
                                                    : "Xoá hẳn tài khoản này"
                                            }
                                            disabled={busy || operator.id === meId}
                                            onClick={() => onDelete(operator)}
                                        >
                                            <Trash2 className="size-3.5" aria-hidden />
                                        </Button>
                                    </div>
                                )}
                            </TableCell>
                        </TableRow>
                    )
                })}
            </TableBody>
        </Table>
    )
}
