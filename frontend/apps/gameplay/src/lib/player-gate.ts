export type PlayerGate =
    | "unauthorized"
    | "not-seated"
    | "gone"
    | "not-live"
    | "loading"

interface GateInput {
    failureStatus: number | undefined
    hasView: boolean
}

export function gateOf(input: GateInput): PlayerGate | null {
    if (input.failureStatus === 401) return "unauthorized"
    if (input.failureStatus === 403) return "not-seated"
    // 404 is a match that no longer exists: erased from the tournament while a seat was
    // still open on it.
    if (input.failureStatus === 404) return "gone"
    if (input.failureStatus === 409) return "not-live"
    if (!input.hasView) return "loading"
    return null
}
