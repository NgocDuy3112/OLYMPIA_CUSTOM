import { describe, expect, it } from "vitest"
import { capsOf } from "@/rounds/ve-dich/stage"
import type { ScreenCore } from "@/rounds/types"

/**
 * `capsOf` guards a projection that lost its capabilities. The throw reaches the operator
 * through the error boundary, which prints `error.message` on screen, so the sentence must
 * read as Vietnamese. It also has to name the reload, which is the only way out of it.
 */
describe("capsOf — a projection with no capabilities", () => {
    it("throws a Vietnamese sentence that names the reload", () => {
        const projection = {} as ScreenCore["v"]["projection"]
        expect(() => capsOf(projection)).toThrow(
            "Máy chủ không gửi quyền của vòng Về đích — tải lại trận."
        )
    })

    it("hands back the capabilities it was given", () => {
        const caps = { canOpenQuestion: true }
        const projection = { capabilities: caps } as unknown as ScreenCore["v"]["projection"]
        expect(capsOf(projection)).toBe(caps)
    })
})
