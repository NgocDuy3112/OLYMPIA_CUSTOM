import { describe, expect, it } from "vitest"
import { ME_QUERY_KEY } from "../wire/me"

describe("ME_QUERY_KEY", () => {
    it('deep-equals ["me"] — the value createQueryClient matches on', () => {
        expect(ME_QUERY_KEY).toEqual(["me"])
        expect(JSON.stringify(ME_QUERY_KEY)).toBe('["me"]')
    })
})
