import { PAGE_SIZE, STATUSES, TABS } from "./catalogue"
import type { Status, TabId, UrlState } from "./types"

const LEGACY_TABS: Record<string, TabId> = {
    KEYWORD: "giai-ma",
    TEXT: "khoi-dong",
    CHOICE: "khoi-dong",
}

export function readUrlState(): UrlState {
    const fallback: UrlState = { tab: "khoi-dong", status: "ALL", search: "", page: 1 }
    if (typeof window === "undefined") return fallback
    const params = new URLSearchParams(window.location.search)
    const tab = params.get("tab") ?? params.get("kind") ?? "khoi-dong"
    const status = params.get("status") ?? "ALL"
    let mapped: TabId = LEGACY_TABS[tab] ?? "khoi-dong"
    if ((TABS as Array<{ id: TabId }>).some((entry) => entry.id === tab)) mapped = tab as TabId
    let initialStatus: Status | "ALL" = "ALL"
    if ((STATUSES as string[]).includes(status)) initialStatus = status as Status
    let page = Number(params.get("page") ?? "1")
    if (!Number.isInteger(page)) page = 1
    if (page < 1) page = 1
    return {
        tab: mapped,
        status: initialStatus,
        search: params.get("search") ?? "",
        page,
    }
}

export function listParams(state: UrlState): URLSearchParams {
    const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String((state.page - 1) * PAGE_SIZE),
        bucket: state.tab,
    })
    if (state.status !== "ALL") params.set("status", state.status)
    if (state.search) params.set("search", state.search)
    return params
}

export function urlOf(state: UrlState): string {
    const params = new URLSearchParams()
    params.set("tab", state.tab)
    if (state.status !== "ALL") params.set("status", state.status)
    if (state.search) params.set("search", state.search)
    if (state.page > 1) params.set("page", String(state.page))
    const query = params.toString()
    let searchPart = ""
    if (query) searchPart = `?${query}`
    return window.location.pathname + searchPart + window.location.hash
}
