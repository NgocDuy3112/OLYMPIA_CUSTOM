import type { QuestionMedia } from "@shared/wire/questions"

export interface Entry {
    roundId: string
    turnId: string
    sourceId: string
    points?: number
    questionText?: string
    kind?: string
    keywordId?: string | null
    badge?: string
    position?: number
    /** The right answer, as the desk reads it — "Đáp án: …" under the question. */
    answer?: string
    media?: QuestionMedia | null
}

export interface BankRow {
    id: string
    kind: string
    questionText: string
    keywordId?: string | null
    tags?: string[]
    payload?: Record<string, unknown>
}

export interface GroupDef {
    bucket: string
    label: string
    typeLabel?: string
    roundId: string
    turnId: string
    points?: number
}

export interface TabDef {
    id: string
    label: string
    groups: GroupDef[]
}
