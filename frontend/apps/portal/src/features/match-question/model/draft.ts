import type { ComposeRow } from "@/components/compose-group"
import { questionCodeOf } from "@/lib/question-code"
import type { QuestionKind } from "@shared/wire/questions"
import { ALL_GROUPS } from "./catalogue"
import type { Entry } from "./types"

export function toComposeRows(entries: Entry[]): ComposeRow[] {
    const seen = new Map<string, number>()
    return entries.map((entry) => {
        const nth = (seen.get(entry.sourceId) ?? 0) + 1
        seen.set(entry.sourceId, nth)
        const bits: string[] = []
        if (entry.position !== undefined) bits.push(`#${entry.position + 1}`)
        if (entry.points !== undefined) bits.push(`${entry.points}đ`)
        const row: ComposeRow = {
            id: `${entry.sourceId}~${nth}`,
            primary: entry.questionText || entry.sourceId,
            // The code reads off where the question sits in the match, so it survives a copy
            // of the same source question landing twice.
            code: questionCodeOf({
                roundId: entry.roundId,
                turnId: entry.turnId,
                kind: (entry.kind ?? "TEXT") as QuestionKind,
                position: entry.position ?? 0,
                points: entry.points ?? 0,
            }),
        }
        if (entry.answer) row.answer = entry.answer
        if (entry.media !== undefined) row.media = entry.media
        if (bits.length > 0) row.secondary = bits.join(" · ")
        if (entry.badge) row.badge = entry.badge
        return row
    })
}

export function flatten(groups: Record<string, Entry[]>): Entry[] {
    return ALL_GROUPS.flatMap((group) => groups[group.bucket] ?? [])
}

export function spliceInto(list: Entry[], index: number, entries: Entry[]): Entry[] {
    const next = [...list]
    next.splice(Math.max(0, Math.min(index, list.length)), 0, ...entries)
    return next
}

export function diffCount(current: Entry[], original: Entry[]): number {
    const tally = (entries: Entry[]) => {
        const map = new Map<string, number>()
        for (const entry of entries) {
            const key = `${entry.roundId}|${entry.turnId}|${entry.sourceId}`
            map.set(key, (map.get(key) ?? 0) + 1)
        }
        return map
    }
    const before = tally(original)
    const after = tally(current)
    let delta = 0
    for (const [key, count] of after) delta += Math.max(0, count - (before.get(key) ?? 0))
    for (const [key, count] of before) delta += Math.max(0, count - (after.get(key) ?? 0))
    return delta
}
