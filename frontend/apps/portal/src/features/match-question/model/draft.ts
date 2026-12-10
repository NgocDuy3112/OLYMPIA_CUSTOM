import type { ComposeRow } from "@/components/compose-group"
import { questionCodeOf } from "@/lib/question-code"
import type { QuestionKind } from "@shared/wire/questions"
import { ALL_GROUPS } from "./catalogue"
import type { Entry } from "./types"

export function toComposeRows(entries: Entry[]): ComposeRow[] {
    const seen = new Map<string, number>()
    const hintsOf = new Map<string, number>()
    const hintOrdinal = new Map<string, number>()
    for (const entry of entries) {
        if (entry.kind !== "TEXT" || !entry.keywordId) continue
        const next = (hintsOf.get(entry.keywordId) ?? 0) + 1
        hintsOf.set(entry.keywordId, next)
        if (!hintOrdinal.has(entry.sourceId)) hintOrdinal.set(entry.sourceId, next)
    }
    return entries.map((entry) => {
        const nth = (seen.get(entry.sourceId) ?? 0) + 1
        seen.set(entry.sourceId, nth)
        const isKey = entry.kind === "KEYWORD" && entry.roundId === "giai-ma"
        const isHint = entry.kind === "TEXT" && entry.keywordId != null
        const hintIndex = isHint ? hintOrdinal.get(entry.sourceId) : undefined
        const bits: string[] = []
        if (isKey) bits.push("#KEY")
        else if (hintIndex !== undefined) bits.push(`#${hintIndex}`)
        else if (entry.position !== undefined) bits.push(`#${entry.position + 1}`)
        if (entry.points !== undefined) bits.push(`${entry.points}đ`)
        const row: ComposeRow = {
            id: `${entry.sourceId}~${nth}`,
            primary: entry.questionText || entry.sourceId,
            code: questionCodeOf({
                roundId: entry.roundId,
                turnId: entry.turnId,
                kind: (entry.kind ?? "TEXT") as QuestionKind,
                position: entry.position ?? 0,
                points: entry.points ?? 0,
                ...(hintIndex !== undefined ? { hintIndex } : {}),
            }),
        }
        if (entry.answer) row.answer = entry.answer
        if (entry.media !== undefined) row.media = entry.media
        if (bits.length > 0) row.secondary = bits.join(" · ")
        if (entry.badge) row.badge = entry.badge
        const hints = hintTally(entry, hintsOf)
        if (hints > 0) row.removesHints = hints
        return row
    })
}

/**
 * Drops the row the desk clicked, addressed the way the list addresses it: a source id plus the
 * number of times it already appeared (`q1~2`), so a duplicated question removes the one that
 * was clicked and not its twin.
 *
 * Removing a keyword question also removes the hints hanging off it — `kind: "TEXT"` entries
 * whose `keywordId` names that keyword — because a hint without its set cannot be played. That
 * worth-the-name line used to read `entries.filter(kind !== "TEXT")`, which kept every keyword
 * and instead deleted the group's text questions: clicking × on a keyword in Giải mã did
 * nothing at all.
 */
export function removeEntry(entries: Entry[], rowId: string): Entry[] {
    const seen = new Map<string, number>()
    let index = -1
    for (let i = 0; i < entries.length; i += 1) {
        const nth = (seen.get(entries[i].sourceId) ?? 0) + 1
        seen.set(entries[i].sourceId, nth)
        if (`${entries[i].sourceId}~${nth}` === rowId) {
            index = i
            break
        }
    }
    if (index < 0) return entries

    const removed = entries[index]
    const next = entries.filter((_, i) => i !== index)
    if (removed.kind !== "KEYWORD") return next
    return next.filter((entry) => !(entry.kind === "TEXT" && entry.keywordId === removed.sourceId))
}

function hintTally(entry: Entry, hintsOf: Map<string, number>): number {
    if (entry.kind !== "KEYWORD") return 0
    return hintsOf.get(entry.sourceId) ?? 0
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
