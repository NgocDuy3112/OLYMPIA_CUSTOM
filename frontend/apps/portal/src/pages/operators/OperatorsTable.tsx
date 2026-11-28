import { Badge } from "@shared/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@shared/ui/table"
import { dateFormat, type Operator } from "./model"

export function OperatorsTable({ operators }: { operators: Operator[] }) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Username</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead className="w-28">Role</TableHead>
                    <TableHead className="w-32">Created</TableHead>
                    <TableHead className="w-28">State</TableHead>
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
                        </TableRow>
                    )
                })}
            </TableBody>
        </Table>
    )
}
