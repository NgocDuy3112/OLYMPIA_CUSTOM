import { describe, expect, it } from "vitest"
import { ApiError } from "@shared/lib/api"
import { CONSOLE_REFUSAL_COPY, consoleRefusalOf } from "@/console/model/console-refusal"

/** The sentence the operator must read, per engine code. */
const EXPECTED: Record<string, string> = {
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
    RACE_IN_PROGRESS: "Cuộc đua ASSIGN chưa ngã ngũ — chờ hết đồng hồ câu",
    WINDOW_CLOSED: "Cửa sổ trả lời đã đóng",
    WINDOW_NOT_OPEN: "Chưa mở cửa sổ trả lời",
    WINDOW_OPEN: "Cửa sổ đang mở — đóng trước đã",
    TOO_LATE: "Đã trễ so với cửa sổ",
    NOT_YOUR_TURN: "Không đúng người của lượt này",
    INVALID_ANSWERER: "Người trả lời không hợp lệ cho câu này",
    INVALID_TARGET: "Người được chọn không hợp lệ",
    UNKNOWN_PLAYER: "Không tìm thấy thí sinh đó trên bàn",
    NO_ANSWER: "Chưa có câu trả lời nào để chấm",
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

describe("consoleRefusalOf — the operator reads Vietnamese, keyed by code", () => {
    it("covers every code the console can provoke, and nothing it cannot", () => {
        expect(Object.keys(CONSOLE_REFUSAL_COPY).sort()).toEqual(Object.keys(EXPECTED).sort())
    })

    for (const [code, sentence] of Object.entries(EXPECTED)) {
        it(`${code} → "${sentence}"`, () => {
            // The engine's English message is irrelevant — only the code is read.
            expect(consoleRefusalOf(new ApiError(409, "the assignment state is wrong", code))).toBe(
                sentence
            )
        })
    }

    it("keeps the server's own sentence for a code it does not know", () => {
        const error = new ApiError(400, "some new engine rule said no", "BRAND_NEW_CODE")
        expect(consoleRefusalOf(error)).toBe("some new engine rule said no")
    })

    it("never shows an empty line when the server sends no message", () => {
        expect(consoleRefusalOf(new ApiError(500, "", undefined))).toBe(
            "Không thực hiện được — thử lại"
        )
    })

    it("turns a dead connection into a sentence about the connection", () => {
        // The three messages a browser throws when the network is gone, one per engine.
        const browserText = [
            "Failed to fetch",
            "Load failed",
            "NetworkError when attempting to fetch resource.",
        ]
        for (const text of browserText) {
            expect(consoleRefusalOf(new Error(text))).toBe("Mất kết nối tới máy chủ — thử lại")
        }
        expect(consoleRefusalOf(new Error("boom"))).toBe("boom")
    })

    it("has nothing to say when nothing failed", () => {
        expect(consoleRefusalOf(null)).toBeNull()
        expect(consoleRefusalOf(undefined)).toBeNull()
    })
})
