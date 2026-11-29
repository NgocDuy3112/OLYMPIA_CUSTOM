import { Trash2 } from "lucide-react"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@shared/ui/table"
import { dateFormat, statusOf, toolsOfScopeIds, type McpKey, type ScopeInfo } from "./model"

export function McpKeysTable({
    keys,
    catalogue,
    onRevoke,
}: {
    keys: McpKey[]
    catalogue: ScopeInfo[]
    onRevoke: (key: McpKey) => void
}) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead className="w-40">Tiền tố</TableHead>
                    <TableHead>Nhãn</TableHead>
                    <TableHead className="w-44">Phạm vi</TableHead>
                    <TableHead>Công cụ</TableHead>
                    <TableHead className="w-28">Trạng thái</TableHead>
                    <TableHead className="w-32">Dùng lần cuối</TableHead>
                    <TableHead className="w-32">Hết hạn</TableHead>
                    <TableHead className="w-28 text-right">Thao tác</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {keys.map((key) => {
                    const status = statusOf(key)
                    let lastUsed = "chưa dùng"
                    if (key.lastUsedAt) lastUsed = dateFormat.format(new Date(key.lastUsedAt))
                    let expires = "không hết hạn"
                    if (key.expiresAt) expires = dateFormat.format(new Date(key.expiresAt))
                    let revokeTitle = "Thu hồi khoá này"
                    if (key.revokedAt) revokeTitle = "Khoá đã thu hồi"
                    return (
                        <TableRow key={key.id}>
                            <TableCell className="font-mono text-sm">{key.prefix}…</TableCell>
                            <TableCell className="font-medium">{key.label}</TableCell>
                            <TableCell>
                                <span className="flex flex-wrap gap-1">
                                    {key.scopes.map((scope) => (
                                        <Badge key={scope} variant="outline">{scope}</Badge>
                                    ))}
                                </span>
                            </TableCell>
                            <TableCell>
                                <span className="flex flex-wrap gap-1">
                                    {toolsOfScopeIds(catalogue, key.scopes).map((tool) => (
                                        <Badge key={tool} variant="secondary" className="font-mono">
                                            {tool}
                                        </Badge>
                                    ))}
                                </span>
                            </TableCell>
                            <TableCell>
                                <Badge variant={status.variant} className={status.className}>
                                    {status.label}
                                </Badge>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{lastUsed}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{expires}</TableCell>
                            <TableCell className="text-right">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={key.revokedAt !== null}
                                    title={revokeTitle}
                                    onClick={() => onRevoke(key)}
                                >
                                    <Trash2 className="size-3.5" aria-hidden /> Thu hồi
                                </Button>
                            </TableCell>
                        </TableRow>
                    )
                })}
            </TableBody>
        </Table>
    )
}
