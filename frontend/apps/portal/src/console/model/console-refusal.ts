import { ApiError } from "@shared/lib/api"

export const CONSOLE_REFUSAL_COPY: Record<string, string> = {
    WRONG_PHASE: "Sai giai đoạn — vòng này không nhận thao tác đó",
    WRONG_PHASE_FOR_POWER: "Quyền năng chỉ dùng ở Về đích Riêng",
    WRONG_STAGE: "Sai giai đoạn của trận",
    PHASE_ENDED: "Giai đoạn này đã kết thúc",
    ENDED: "Vòng đã kết thúc",
    WRONG_ROUND: "Thao tác không khớp vòng đang chạy",

    ALREADY_OPEN: "Đang có câu mở — đóng hoặc chấm xong rồi thao tác tiếp",
    NOTHING_OPEN: "Chưa có câu nào đang mở",
    QUESTION_OPEN: "Câu này đang mở rồi",
    INVALID_QUESTION: "Câu này không thuộc bộ của lượt",
    NOT_REVEALED: "Chưa mở đề cho câu này",

    CLOCK_STILL_RUNNING: "Đồng hồ câu chưa hết — chờ về 0",
    CLOCK_NOT_STARTED: "Chưa bấm Đếm giờ cho câu này",

    ALREADY_BUZZED: "Đã có người bấm chuông",
    WINDOW_CLOSED: "Cửa sổ trả lời đã đóng",
    WINDOW_NOT_OPEN: "Chưa mở cửa sổ trả lời",
    WINDOW_OPEN: "Cửa sổ đang mở — đóng trước đã",
    TOO_LATE: "Đã trễ so với cửa sổ",

    NOT_YOUR_TURN: "Không đúng người của lượt này",
    INVALID_ANSWERER: "Người trả lời không hợp lệ cho câu này",
    UNKNOWN_PLAYER: "Không tìm thấy thí sinh đó trên bàn",
    NO_ANSWER: "Chưa có câu trả lời nào để chấm",
    DELTA_STEP: "Điểm sửa phải là bội số của 5",

    POWER_UNAVAILABLE: "Quyền năng này đã dùng hoặc không còn",
    ONE_POWER_PER_TURN: "Mỗi lượt chỉ dùng một quyền năng",

    PICKS_NOT_CONFIRMED: "Chưa Xác nhận bộ câu của lượt",
    UNJUDGED_ANSWERS: "Còn đáp án chưa chấm",
    NO_OPEN_HINT: "Chưa mở gợi ý nào",
    WRONG_COUNT: "Sai số lượng mục gửi lên",

    TIEBREAK_ENDED: "Loạt phụ đã kết thúc",
    TIEBREAK_ALREADY_RUNNING: "Loạt phụ đang chạy",

    VALIDATION: "Thiếu hoặc sai tham số — thử lại",
}

const GENERIC_REFUSAL = "Không thực hiện được — thử lại"

const TRANSPORT_FAILURES = new Set([
    "Failed to fetch",
    "Load failed",
    "NetworkError when attempting to fetch resource.",
])

export function consoleRefusalOf(error: unknown): string | null {
    if (!error) return null
    if (error instanceof ApiError) {
        const copy = error.code === undefined ? undefined : CONSOLE_REFUSAL_COPY[error.code]
        if (copy !== undefined) return copy
        if (error.message.length > 0) return error.message
        return GENERIC_REFUSAL
    }
    if (error instanceof Error) {
        if (TRANSPORT_FAILURES.has(error.message)) return "Mất kết nối tới máy chủ — thử lại"
        return error.message
    }
    return GENERIC_REFUSAL
}
