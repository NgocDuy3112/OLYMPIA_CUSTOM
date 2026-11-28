import { describe, expect, it } from "vitest"
import { ME_QUERY_KEY } from "../wire/me"

/**
 * `shared/lib/query.ts` compares this key by **value** to decide whether a 401 belongs to
 * the session query itself (do not invalidate — the login screen is handling it) or to some
 * other query (invalidate the session and repaint the app as signed out). Change the
 * literal — `["me", something]`, `["session"]` — and that guard silently stops matching:
 * the app keeps painting stale data after the session dies, with no error anywhere.
 *
 * So the literal is pinned here. `shared/session.ts` re-exports this same constant (it does
 * not declare one of its own), which is why one pin covers all four apps.
 */
describe("ME_QUERY_KEY", () => {
    it('deep-equals ["me"] — the value createQueryClient matches on', () => {
        expect(ME_QUERY_KEY).toEqual(["me"])
        expect(JSON.stringify(ME_QUERY_KEY)).toBe('["me"]')
    })
})
