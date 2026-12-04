import { Badge } from "@shared/ui/badge"
import { STATUS_LABEL } from "../model"
import type { Status } from "../model"

export function StatusBadge({ status }: { status: Status }) {
    let variant: "default" | "secondary" | "outline" = "outline"
    if (status === "PUBLISHED") variant = "default"
    return <Badge variant={variant}>{STATUS_LABEL[status]}</Badge>
}
