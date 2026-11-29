export interface MatchLogQuestionRef {
    roundId: string
    order: number
    text: string
}

export interface MatchLogItem {
    id: string
    source: "audit" | "match_event"
    action: string
    at: string
    actorName: string | null
    targetName: string | null
    questionRef: MatchLogQuestionRef | null
    details: unknown
}

export interface MatchLogResponse {
    items: MatchLogItem[]
    hasMore: boolean
}

export interface MatchLogStreamFrame {
    v: number
    type: "match_log"
    at: string
    data: { entry: MatchLogItem }
}
