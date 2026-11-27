import { STATUS_LABEL } from "./catalogue"
import type { Status } from "./types"

export interface BulkReport {
    action: string
    total: number
    affected: number
    ids: string[]
    errors: Array<{ id: string; code: string; message: string }>
}

export type BulkInput =
    | { action: "status"; ids: string[]; status: Status }
    | { action: "duplicate"; ids: string[] }
    | { action: "group"; ids: string[]; bucket: string }

export const bulkLabelOf = (input: BulkInput): string => {
    if (input.action === "status") return `Đổi trạng thái → ${STATUS_LABEL[input.status]}`
    if (input.action === "duplicate") return "Nhân bản"
    return `Gắn nhóm ${input.bucket}`
}

export const isBulkReport = (value: unknown): value is BulkReport =>
    typeof value === "object" &&
    value !== null &&
    "total" in value &&
    typeof value.total === "number" &&
    "affected" in value &&
    typeof value.affected === "number" &&
    "errors" in value &&
    Array.isArray(value.errors)

export const bulkFlashOf = (input: BulkInput, report: BulkReport): string => {
    const label = bulkLabelOf(input)
    const first = report.errors[0]
    if (first) return `${label}: ${report.affected}/${report.total} thành công — lỗi đầu: ${first.message}`
    return `${label}: ${report.affected}/${report.total} câu đã xử lý.`
}
