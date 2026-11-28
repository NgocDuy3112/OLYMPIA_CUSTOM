import { ApiError } from "@shared/lib/api"

/**
 * What the operator reads when the server refuses a console press, keyed by the engine's
 * error **code** — never by its message. Engine messages are English, and some carry
 * internals (a raw player uuid in `ALREADY_BUZZED`, a seat id in `INVALID_TARGET`) that do
 * not belong on an operator screen.
 *
 * The gameplay deck already does this for its own presses (`apps/gameplay/src/lib/flash.ts`);
 * this is the operator's half. Where a code means one thing on the console, it gets one
 * sentence — the operator can see the stage, so "đang có câu mở" is enough context.
 *
 * Codes deliberately left out: anything the console cannot provoke (player submit paths) and
 * `*_INVALID` internal-state failures, where the server's own message is the truth an engineer
 * needs. Those fall through to the message — never swallowed.
 */
/** Exported so the test can pin that every mapped code has its own sentence. */
export const CONSOLE_REFUSAL_COPY: Record<string, string> = {
    // stage / phase
    WRONG_PHASE: "Sai giai đoạn — vòng này không nhận thao tác đó",
    WRONG_PHASE_FOR_POWER: "Quyền năng chỉ dùng ở Về đích Riêng",
    WRONG_STAGE: "Sai giai đoạn của trận",
    PHASE_ENDED: "Giai đoạn này đã kết thúc",
    ENDED: "Vòng đã kết thúc",
    WRONG_ROUND: "Thao tác không khớp vòng đang chạy",

    // what is open
    ALREADY_OPEN: "Đang có câu mở — đóng hoặc chấm xong rồi thao tác tiếp",
    NOTHING_OPEN: "Chưa có câu nào đang mở",
    QUESTION_OPEN: "Câu này đang mở rồi",
    INVALID_QUESTION: "Câu này không thuộc bộ của lượt",
    NOT_REVEALED: "Chưa mở đề cho câu này",

    // clock
    CLOCK_STILL_RUNNING: "Đồng hồ câu chưa hết — chờ về 0",
    CLOCK_NOT_STARTED: "Chưa bấm Đếm giờ cho câu này",

    // buzz window / duel
    ALREADY_BUZZED: "Đã có người bấm chuông",
    RACE_IN_PROGRESS: "Cuộc đua ASSIGN chưa ngã ngũ — chờ hết đồng hồ câu",
    WINDOW_CLOSED: "Cửa sổ trả lời đã đóng",
    WINDOW_NOT_OPEN: "Chưa mở cửa sổ trả lời",
    WINDOW_OPEN: "Cửa sổ đang mở — đóng trước đã",
    TOO_LATE: "Đã trễ so với cửa sổ",

    // people / turns
    NOT_YOUR_TURN: "Không đúng người của lượt này",
    INVALID_ANSWERER: "Người trả lời không hợp lệ cho câu này",
    INVALID_TARGET: "Người được chọn không hợp lệ",
    UNKNOWN_PLAYER: "Không tìm thấy thí sinh đó trên bàn",
    NO_ANSWER: "Chưa có câu trả lời nào để chấm",

    // powers
    POWER_UNAVAILABLE: "Quyền năng này đã dùng hoặc không còn",
    ONE_POWER_PER_TURN: "Mỗi lượt chỉ dùng một quyền năng",

    // picks / grading gates
    PICKS_NOT_CONFIRMED: "Chưa Xác nhận bộ câu của lượt",
    UNJUDGED_ANSWERS: "Còn đáp án chưa chấm",
    NO_OPEN_HINT: "Chưa mở gợi ý nào",
    WRONG_COUNT: "Sai số lượng mục gửi lên",

    // tiebreak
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

/**
 * One console refusal, in Vietnamese when the code is known. An unmapped code keeps the
 * server's own message on purpose: the operator is the one who can act on it, and hiding a
 * rule the console does not know about would leave a dead-looking button with no reason.
 */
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
