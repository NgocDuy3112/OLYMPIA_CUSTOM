import type { QueryClient } from "@tanstack/react-query"

export function isOlderView(
    frame: { version?: number } | null | undefined,
    cached: { version?: number } | null | undefined
): boolean {
    if (!frame || !cached) return false
    if (typeof frame.version !== "number" || typeof cached.version !== "number") return false
    return frame.version < cached.version
}

export function acceptNewerView<View extends { version?: number }>(
    queryClient: Pick<QueryClient, "getQueryData" | "setQueryData">,
    queryKey: readonly unknown[],
    view: View
): void {
    if (isOlderView(view, queryClient.getQueryData<View>(queryKey))) return
    queryClient.setQueryData<View>(queryKey, view)
}

export function keepNewestRead<T extends { version?: number }>(old: T | undefined, next: T): T {
    if (old !== undefined && isOlderView(next, old)) return old
    return next
}
