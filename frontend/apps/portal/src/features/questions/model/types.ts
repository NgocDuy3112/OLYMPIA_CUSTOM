export type Kind = "CHOICE" | "TEXT" | "KEYWORD"
export type Status = "DRAFT" | "PUBLISHED"

export interface QuestionUsageItem {
    id: string
    tournamentId: string
    tournamentName: string
    label: string
    stageId: string
    status: string
}

export interface BankQuestion {
    id: string
    kind: Kind
    questionText: string
    keywordId?: string | null
    status: Status
    tags?: string[]
    payload: Record<string, unknown>
    updatedAt: string
    assignedMatches?: QuestionUsageItem[]
}

export interface Paged {
    items: BankQuestion[]
    total: number
}

export type TabId = "khoi-dong" | "giai-ma" | "but-pha" | "ve-dich"

export interface GroupDef {
    bucket: string | null
    label: string
}

export interface TabDef {
    id: TabId
    label: string
    groups: GroupDef[]
}

export interface UrlState {
    tab: TabId
    status: Status | "ALL"
    search: string
    page: number
}
