import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useControllerHeartbeat } from "@/console/model/use-controller-heartbeat"

const OK = { id: "u1", name: "Ada", active: true }
const REFUSAL = { error: "CONFLICT", message: "match is controlled by Ada" }

function jsonResponse(body: unknown, status = 200): Response {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: "",
        json: async () => body,
    } as unknown as Response
}

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

const flush = () =>
    act(async () => {
        await Promise.resolve()
    })

describe("the controller heartbeat", () => {
    it("waits one interval before the first beat so the console's claim lands first", async () => {
        vi.useFakeTimers()
        const fetchMock = vi.fn(async () => jsonResponse(OK))
        vi.stubGlobal("fetch", fetchMock)

        const { result } = renderHook(() => useControllerHeartbeat("t1", "m1"))
        await flush()
        expect(fetchMock).not.toHaveBeenCalled()
        expect(result.current).toBeNull()

        await act(async () => {
            vi.advanceTimersByTime(30_000)
        })
        await flush()
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(result.current).toBeNull()

        await act(async () => {
            vi.advanceTimersByTime(30_000)
        })
        await flush()
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it("reports the holder on 409, keeps polling, and clears once the hold is back", async () => {
        vi.useFakeTimers()
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(jsonResponse(REFUSAL, 409))
            .mockResolvedValue(jsonResponse(OK))
        vi.stubGlobal("fetch", fetchMock)

        const { result } = renderHook(() => useControllerHeartbeat("t1", "m1"))

        await act(async () => {
            vi.advanceTimersByTime(30_000)
        })
        await flush()
        expect(result.current).toBe("match is controlled by Ada")

        // The refusal must not kill the poll: a takeover or a stale lease
        // lets the next beat succeed, which drops the banner.
        await act(async () => {
            vi.advanceTimersByTime(30_000)
        })
        await flush()
        expect(fetchMock).toHaveBeenCalledTimes(2)
        expect(result.current).toBeNull()
    })
})

describe("the controller heartbeat — a console that is only watching", () => {
    it("never beats while the viewer flag is off", async () => {
        vi.useFakeTimers()
        const fetchMock = vi.fn(async () => jsonResponse(OK))
        vi.stubGlobal("fetch", fetchMock)

        const { result } = renderHook(() => useControllerHeartbeat("t1", "m1", false))
        await flush()

        await act(async () => {
            vi.advanceTimersByTime(90_000)
        })
        await flush()

        expect(fetchMock).not.toHaveBeenCalled()
        expect(result.current).toBeNull()
    })
})
