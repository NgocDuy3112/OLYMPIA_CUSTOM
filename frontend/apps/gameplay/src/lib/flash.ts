import { ApiError } from "@shared/lib/api"

const REFUSAL_COPY: Record<string, string> = {
    ALREADY_BUZZED: "Người khác đã bấm chuông trước",
    TOO_LATE: "Đã trễ — cửa sổ bấm chuông vừa đóng",
    WINDOW_CLOSED: "Cửa sổ trả lời đã đóng",
    WINDOW_NOT_OPEN: "Chưa mở — chờ hiệu lệnh",
    NOT_YOUR_TURN: "Câu này không phải lượt của bạn",
}

const GENERIC_REFUSAL = "Không thực hiện được — thử lại"

const ENGINE_CODE = /^[A-Z][A-Z0-9_]*$/

const TRANSPORT_FAILURES = new Set([
    "Failed to fetch",
    "Load failed",
    "NetworkError when attempting to fetch resource.",
])

export function refusalCopyOf(code: string | undefined): string {
    if (code === undefined) return GENERIC_REFUSAL
    const copy = REFUSAL_COPY[code]
    if (copy !== undefined) return copy
    if (!ENGINE_CODE.test(code)) return GENERIC_REFUSAL
    return `${GENERIC_REFUSAL} (${code})`
}

export function refusalOf(error: unknown): string | null {
    if (!error) return null
    if (error instanceof ApiError) return refusalCopyOf(error.code)
    if (error instanceof Error) {
        if (TRANSPORT_FAILURES.has(error.message)) return "Mất kết nối — kiểm tra mạng và thử lại"
        return error.message
    }
    return "Không gửi được — thử lại"
}

export function flashOf(...errors: unknown[]): string | null {
    for (const error of errors) {
        const refusal = refusalOf(error)
        if (refusal) return refusal
    }
    return null
}
