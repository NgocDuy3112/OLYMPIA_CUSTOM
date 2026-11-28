import { ApiError } from "@shared/lib/api"

/**
 * What a player reads when the server refuses a press, keyed by the engine's error
 * **code** — never by its message. Engine messages are English, and one of them
 * (`ALREADY_BUZZED`) carries the uuid of whoever won the race, which the player who
 * lost it must never see. Only codes whose meaning is unambiguous across the rounds
 * belong here: `ALREADY_OPEN` for instance means "a question is already open" in a
 * dozen places, so it takes the generic line with its code instead.
 */
const REFUSAL_COPY: Record<string, string> = {
    ALREADY_BUZZED: "Người khác đã bấm chuông trước",
    TOO_LATE: "Đã trễ — cửa sổ bấm chuông vừa đóng",
    WINDOW_CLOSED: "Cửa sổ trả lời đã đóng",
    WINDOW_NOT_OPEN: "Chưa mở — chờ hiệu lệnh",
    NOT_YOUR_TURN: "Câu này không phải lượt của bạn",
}

const GENERIC_REFUSAL = "Không thực hiện được — thử lại"

/** Engine codes are SCREAMING_SNAKE; anything else is noise the player should not read. */
const ENGINE_CODE = /^[A-Z][A-Z0-9_]*$/

/** What the browser says when the request never reached the server. */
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
