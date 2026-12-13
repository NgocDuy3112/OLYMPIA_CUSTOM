export type PlayerEventKind =
    | "draft"
    | "submit"
    | "focus"
    | "blur"
    | "visibility"
    | "click"
    | "ws_open"
    | "ws_close"

export interface PlayerLogRow {
    seq: number
    userId: string
    roundId: string | null
    questionId: string | null
    kind: PlayerEventKind
    payload: Record<string, unknown> | null
    clientAt: string | null
    at: string
}

export const KIND_LABEL: Record<PlayerEventKind, string> = {
    draft: "Đang gõ",
    submit: "Gửi",
    focus: "Quay lại cửa sổ",
    blur: "Rời cửa sổ",
    visibility: "Đổi tab",
    click: "Bấm",
    ws_open: "Kết nối live",
    ws_close: "Mất kết nối live",
}

export function textOf(row: PlayerLogRow): string {
    const value = row.payload?.text
    return typeof value === "string" ? value : ""
}

export function labelOf(row: PlayerLogRow): string {
    const value = row.payload?.label
    return typeof value === "string" ? value : ""
}

export function visibilityOf(row: PlayerLogRow): string {
    const value = row.payload?.state
    if (value === "hidden") return "sang tab khác"
    if (value === "visible") return "quay lại tab này"
    return typeof value === "string" ? value : ""
}

export interface LogLine {
    row: PlayerLogRow
    text: string
}

/** Two consecutive drafts that differ are the interesting ones: that is a draft being erased. */
export function draftChanged(previous: PlayerLogRow | null, row: PlayerLogRow): boolean {
    if (row.kind !== "draft") return false
    if (previous === null || previous.kind !== "draft") return true
    if (previous.questionId !== row.questionId) return true
    return textOf(previous) !== textOf(row)
}

export function timeOf(at: string): string {
    return new Date(at).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    })
}
