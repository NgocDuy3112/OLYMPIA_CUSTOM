import type { ComposeRow } from "@/components/compose-group"

export interface QuestionUsageRow {
    questionId: string
    sourceId: string | null
    roundId: string
    openedAt: string
    source: "live" | "backfill"
}

export function playedSourceIds(rows: QuestionUsageRow[] | undefined): Set<string> {
    const played = new Set<string>()
    for (const row of rows ?? []) {
        if (row.sourceId) played.add(row.sourceId)
    }
    return played
}

/** A row is keyed `${sourceId}~${nth}`, and usage is recorded per bank question. */
export function markPlayed(rows: ComposeRow[], played?: Set<string>): ComposeRow[] {
    if (!played || played.size === 0) return rows
    return rows.map((row) => {
        const sourceId = row.id.split("~")[0]
        if (!played.has(sourceId)) return row
        const badge = row.badge === undefined ? "đã chơi" : `${row.badge} · đã chơi`
        return { ...row, badge }
    })
}
