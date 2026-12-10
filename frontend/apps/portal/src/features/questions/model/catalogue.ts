import { EyeOff, Globe, Pencil } from "lucide-react"
import type { BankQuestion, GroupDef, Status, TabDef, TabId } from "./types"

export const PAGE_SIZE = 30
export const HINT_MAX = 8
export const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" })

export const STATUS_LABEL: Record<Status, string> = {
    DRAFT: "Bản nháp",
    PUBLISHED: "Đã đăng",
}

export const TRANSITIONS: Record<Status, Array<{ to: Status; label: string; adminOnly?: boolean }>> = {
    DRAFT: [{ to: "PUBLISHED", label: "Đăng", adminOnly: true }],
    PUBLISHED: [{ to: "DRAFT", label: "Gỡ đăng" }],
}

export const TRANSITION_ICON: Record<string, typeof Pencil> = {
    "Đăng": Globe,
    "Gỡ đăng": EyeOff,
}

export const TABS: TabDef[] = [
    {
        id: "khoi-dong",
        label: "Khởi động",
        groups: [
            { bucket: "khoi-dong:rieng", label: "Riêng" },
            { bucket: "khoi-dong:chung", label: "Chung" },
        ],
    },
    {
        id: "giai-ma",
        label: "Giải mã",
        groups: [{ bucket: "giai-ma", label: "Từ khóa" }],
    },
    {
        id: "but-pha",
        label: "Bứt phá",
        groups: [{ bucket: "but-pha", label: "Bứt phá" }],
    },
    {
        id: "ve-dich",
        label: "Về đích",
        groups: [
            { bucket: "ve-dich:20", label: "20 điểm" },
            { bucket: "ve-dich:30", label: "30 điểm" },
            { bucket: "ve-dich:40", label: "40 điểm" },
            { bucket: "ve-dich:50", label: "50 điểm" },
        ],
    },
]

export const UNASSIGNED: GroupDef = { bucket: null, label: "Chưa gán nhóm" }

export const BUCKET_TAGS = new Set(
    TABS.flatMap((tab) => tab.groups.map((group) => group.bucket)).filter(
        (bucket): bucket is string => bucket !== null
    )
)

export const STATUSES: Status[] = ["DRAFT", "PUBLISHED"]

export function activeTab(id: TabId): TabDef {
    return TABS.find((tab) => tab.id === id) ?? TABS[0]
}

export function bucketOf(row: BankQuestion): string | null {
    const tagged = (row.tags ?? []).find((tag) => BUCKET_TAGS.has(tag))
    if (tagged) return tagged
    const carrier = (row.payload as { bucket?: unknown }).bucket
    if (typeof carrier === "string" && carrier.length > 0) return carrier
    if (row.kind === "KEYWORD") return "giai-ma"
    if (row.kind === "TEXT" && row.keywordId != null) return "giai-ma"
    return null
}

/**
 * The mechanic, which is the row's `kind` — how a player answers and how it is judged.
 * Whether the wall shows option buttons is a separate fact, carried by the payload
 * (`hasChoiceFace`); the two used to share one badge, which read as a contradiction on an
 * ORAL question that carried options.
 */
export function kindLabelOf(row: BankQuestion): string {
    return row.kind
}

export function hasChoiceFace(row: BankQuestion): boolean {
    const options = (row.payload as { options?: unknown }).options
    return Array.isArray(options) && options.length > 1
}

export function belongsToTab(bucket: string | null, tab: TabId): boolean {
    if (!bucket) return false
    return bucket === tab || bucket.startsWith(`${tab}:`)
}

export function answerSummary(row: BankQuestion): string | null {
    const payload = row.payload as {
        acceptedAnswers?: string[]
        options?: Array<{ id: string; text: string }>
        correctSet?: string[]
        code?: string
    }
    if (row.kind === "TEXT") {
        const answers = payload.acceptedAnswers ?? []
        if (answers.length > 0) return `→ ${answers.join(" · ")}`
        const text = new Map((payload.options ?? []).map((option) => [option.id, option.text]))
        const correct = (payload.correctSet ?? [])
            .map((id) => text.get(id))
            .filter((value): value is string => Boolean(value))
        if (correct.length > 0) return `→ ${correct.join(" · ")}`
        return null
    }
    if (payload.code) return `→ ${payload.code}`
    return null
}

export function bucketLabel(bucket: string | null): string | null {
    if (!bucket) return null
    for (const tabDef of TABS) {
        for (const group of tabDef.groups) {
            if (group.bucket === bucket) return `${tabDef.label} · ${group.label}`
        }
    }
    return bucket
}

export function groupLabelOf(bucket: string | null): string | null {
    if (!bucket) return null
    for (const tabDef of TABS) {
        for (const group of tabDef.groups) {
            if (group.bucket === bucket) return group.label
        }
    }
    return bucket
}
