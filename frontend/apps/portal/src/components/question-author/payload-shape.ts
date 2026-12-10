export type PayloadShape = "keyword" | "text"
export type QuestionKind = "TEXT" | "KEYWORD"

export interface QuestionMedia {
    url: string
    type: "image" | "audio" | "video"
}

export interface AuthorDraft {
    bucket: string
    questionText: string
    accepted: string
    code: string
    keywordId: string
    media: QuestionMedia | null
}

export interface AuthorSave {
    kind: QuestionKind
    questionText: string
    keywordId: string | null
    payload: Record<string, unknown>
    tags: string[]
    media: QuestionMedia | null
}

export interface AuthorRow {
    kind?: string
    questionText: string
    keywordId?: string | null
    payload?: Record<string, unknown>
    tags?: string[]
    media?: QuestionMedia | null
}

export const HINT_MAX = 8

interface BucketChoice {
    value: string
    label: string
}

export const BUCKET_GROUPS: Array<{ group: string; choices: BucketChoice[] }> = [
    {
        group: "Khởi động",
        choices: [
            { value: "khoi-dong:rieng", label: "Riêng" },
            { value: "khoi-dong:chung", label: "Chung" },
        ],
    },
    { group: "Giải mã", choices: [{ value: "giai-ma", label: "Từ khóa" }] },
    { group: "Bứt phá", choices: [{ value: "but-pha", label: "Bứt phá" }] },
    {
        group: "Câu hỏi phụ",
        choices: [{ value: "cau-hoi-phu", label: "Câu hỏi phụ" }],
    },
    {
        group: "Về đích",
        choices: [
            { value: "ve-dich:20", label: "20 điểm" },
            { value: "ve-dich:30", label: "30 điểm" },
            { value: "ve-dich:40", label: "40 điểm" },
            { value: "ve-dich:50", label: "50 điểm" },
        ],
    },
]

export const BUCKET_VALUES = new Set(BUCKET_GROUPS.flatMap((g) => g.choices.map((c) => c.value)))

export function payloadShapeOf(bucket: string, linked: boolean): PayloadShape {
    if (linked) return "text"
    if (bucket === "giai-ma") return "keyword"
    return "text"
}

export function kindFor(shape: PayloadShape, keywordId: string): QuestionKind {
    if (keywordId) return "TEXT"
    if (shape === "keyword") return "KEYWORD"
    return "TEXT"
}

export function draftFrom(row: AuthorRow | null | undefined, bucket?: string, presetKeywordId?: string): AuthorDraft {
    const base: AuthorDraft = {
        bucket: bucket ?? "",
        questionText: row?.questionText ?? "",
        accepted: "",
        code: "",
        keywordId: row?.keywordId ?? presetKeywordId ?? "",
        media: row?.media ?? null,
    }
    if (!base.bucket && (presetKeywordId || row?.keywordId != null)) base.bucket = "giai-ma"
    if (!base.bucket && row) {
        let carried = (row.tags ?? []).find((tag) => BUCKET_VALUES.has(tag))
        if (carried === undefined) {
            const carrier = row.payload?.bucket
            if (typeof carrier === "string") {
                if (BUCKET_VALUES.has(carrier)) carried = carrier
            }
        }
        if (carried) base.bucket = carried
    }
    if (!row?.payload) return base
    const payload = row.payload
    if (Array.isArray(payload.acceptedAnswers)) {
        base.accepted = (payload.acceptedAnswers as string[]).join("\n")
    }
    if (typeof payload.code === "string") base.code = payload.code
    return base
}

export function buildPayload(shape: PayloadShape, draft: AuthorDraft): Record<string, unknown> | null {
    if (shape === "keyword") {
        if (!draft.code.trim()) return null
        return { code: draft.code.trim() }
    }
    const acceptedAnswers = draft.accepted
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
    if (acceptedAnswers.length === 0) return null
    return { acceptedAnswers }
}

export function stripBridge(value: Record<string, unknown>): Record<string, unknown> {
    const rest = { ...value }
    delete rest.type
    delete rest.bucket
    return rest
}

export function reasonFor(shape: PayloadShape): string {
    if (shape === "keyword") return "Từ khoá cần có mã."
    return "Nhóm này cần ít nhất một đáp án chấp nhận (mỗi dòng một đáp án)."
}
