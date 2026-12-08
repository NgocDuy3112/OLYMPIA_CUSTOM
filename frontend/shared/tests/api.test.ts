import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiError, api } from "../lib/api"

interface Stub {
    status?: number
    contentType?: string
    body?: unknown
    unparsable?: boolean
}

/** What the edge proxy answers when it has no rule for the path: the SPA shell. */
function stubFetch({ status = 200, contentType, body, unparsable = false }: Stub) {
    vi.stubGlobal("fetch", vi.fn(async () => ({
        ok: status >= 200 && status < 300,
        status,
        statusText: "",
        headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? contentType ?? null : null) },
        json: async () => {
            if (unparsable) throw new SyntaxError("Unexpected token '<'")
            return body
        },
    } as unknown as Response)))
}

afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
})

describe("api — a 200 whose body is not JSON", () => {
    it("refuses the SPA shell instead of handing the caller a null read", async () => {
        stubFetch({ contentType: "text/html; charset=utf-8", unparsable: true })

        await expect(api("/api/spectate/tournaments/t1/matches/m1/live"))
            .rejects
            .toThrow(/reverse proxy/)
    })

    it("names the failure as an ApiError a caller can show", async () => {
        stubFetch({ contentType: "text/html", unparsable: true })

        const error = await api("/api/spectate/tournaments/t1/matches/m1/live").catch((e: unknown) => e)
        expect(error).toBeInstanceOf(ApiError)
        expect((error as ApiError).code).toBe("not_json")
    })

    it("keeps an empty 200 as it was — endpoints answer that with nothing", async () => {
        stubFetch({ body: null })

        await expect(api<void>("/api/matches/m1/voice", { method: "POST" })).resolves.toBeNull()
    })

    it("still returns a parsed body", async () => {
        stubFetch({ contentType: "application/json", body: { open: [] } })

        await expect(api<{ open: [] }>("/api/x")).resolves.toEqual({ open: [] })
    })

    it("still throws the API's own error message on a non-2xx JSON body", async () => {
        stubFetch({ status: 404, contentType: "application/json", body: { message: "no live round" } })

        await expect(api("/api/spectate/tournaments/t1/matches/m1/live"))
            .rejects
            .toMatchObject({ status: 404, message: "no live round" })
    })
})
