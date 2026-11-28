import { describe, expect, it } from "vitest"
import { ApiError } from "@shared/lib/api"
import { flashOf, refusalCopyOf, refusalOf } from "@/lib/flash"


describe("refusalOf", () => {
    it("passes a transport error's message through", () => {
        expect(refusalOf(new Error("Vòng đã đóng"))).toBe("Vòng đã đóng")
    })

    it("says nothing when the mutation did not fail", () => {
        expect(refusalOf(null)).toBeNull()
        expect(refusalOf(undefined)).toBeNull()
    })

    it("has a line for a rejection that is not an Error", () => {
        expect(refusalOf("409")).toBe("Không gửi được — thử lại")
        expect(refusalOf({ status: 409 })).toBe("Không gửi được — thử lại")
    })

    it("does not hand a player the browser's network English", () => {
        expect(refusalOf(new TypeError("Failed to fetch"))).toBe("Mất kết nối — kiểm tra mạng và thử lại")
        expect(refusalOf(new TypeError("Load failed"))).toBe("Mất kết nối — kiểm tra mạng và thử lại")
    })
})

describe("refusalOf — an engine refusal is read by its code, never its message", () => {
    it("answers the buzz refusals in Vietnamese", () => {
        expect(refusalOf(new ApiError(409, "someone already buzzed first", "ALREADY_BUZZED")))
            .toBe("Người khác đã bấm chuông trước")
        expect(refusalOf(new ApiError(409, "the buzz window has passed", "TOO_LATE")))
            .toBe("Đã trễ — cửa sổ bấm chuông vừa đóng")
        expect(refusalOf(new ApiError(409, "the answer window has closed", "WINDOW_CLOSED")))
            .toBe("Cửa sổ trả lời đã đóng")
        expect(refusalOf(new ApiError(409, "the buzz window has not opened", "WINDOW_NOT_OPEN")))
            .toBe("Chưa mở — chờ hiệu lệnh")
        expect(refusalOf(new ApiError(409, "you are answering this question, not buzzing it", "NOT_YOUR_TURN")))
            .toBe("Câu này không phải lượt của bạn")
    })

    it("never echoes the uuid the engine puts in ALREADY_BUZZED", () => {
        // The engine's own message is `$"{Buzzer} already buzzed"` — a raw player id.
        const leak = new ApiError(
            409,
            "0f2f5dc2-91f4-4f13-9a1e-6d8a1b3c4d5e already buzzed",
            "ALREADY_BUZZED",
        )

        expect(refusalOf(leak)).toBe("Người khác đã bấm chuông trước")
        expect(refusalOf(leak)).not.toContain("0f2f5dc2")
    })

    it("names an unmapped engine code instead of its English message", () => {
        expect(refusalOf(new ApiError(409, "no question is open", "NOTHING_OPEN")))
            .toBe("Không thực hiện được — thử lại (NOTHING_OPEN)")
    })

    it("drops a body's error string when it is not an engine code", () => {
        // A 500 arrives as Fastify's `{ error: "Internal Server Error" }`.
        expect(refusalOf(new ApiError(500, "Internal Server Error", "Internal Server Error")))
            .toBe("Không thực hiện được — thử lại")
        expect(refusalOf(new ApiError(0, "boom"))).toBe("Không thực hiện được — thử lại")
    })
})

describe("refusalCopyOf — the code table itself", () => {
    it("has Vietnamese copy for every code it maps", () => {
        for (const code of ["ALREADY_BUZZED", "TOO_LATE", "WINDOW_CLOSED", "WINDOW_NOT_OPEN", "NOT_YOUR_TURN"]) {
            const copy = refusalCopyOf(code)
            expect(copy, code).not.toMatch(/[a-z]{4,}/)
            expect(copy, code).not.toMatch(/[0-9a-f]{8}-/)
        }
    })

    it("always has a line, mapped or not", () => {
        expect(refusalCopyOf(undefined)).toBe("Không thực hiện được — thử lại")
        expect(refusalCopyOf("SOMETHING_NEW")).toBe("Không thực hiện được — thử lại (SOMETHING_NEW)")
    })
})

describe("flashOf — one line, in priority order", () => {
    it("says nothing when every mutation is clean", () => {
        expect(flashOf(null, null, null)).toBeNull()
        expect(flashOf()).toBeNull()
    })

    it("reports the first refusal that exists", () => {
        expect(flashOf(null, new Error("hết giờ"), new Error("khác"))).toBe("hết giờ")
    })

    it("keeps the control order when several failed", () => {
        expect(flashOf(new Error("nộp bài"), new Error("từ khoá"))).toBe("nộp bài")
    })

    it("translates a refused buzz before showing a later answer error", () => {
        expect(flashOf(
            new ApiError(409, "someone already buzzed first", "ALREADY_BUZZED"),
            new Error("hết giờ"),
        )).toBe("Người khác đã bấm chuông trước")
    })
})
