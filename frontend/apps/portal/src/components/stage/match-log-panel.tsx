import { useEffect, useRef, type ReactNode } from "react"
import { ApiError } from "@shared/lib/api"
import { useMatchAuditLog } from "@shared/http/match-log"
import { DECK_PAD, TYPE, pt } from "@shared/deck/geometry"
import type { MatchLogItem } from "@shared/wire/match-log"
import { ACTION_LABELS } from "./action-labels"

function timeOf(at: string): string {
    return new Date(at).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    })
}

function errorTextOf(error: unknown): string {
    if (error instanceof ApiError) {
        if (error.status === 403 || error.status === 409) return "Không có quyền xem nhật ký"
        if (error.status === 404) return "Không tìm thấy trận đấu"
        return error.message
    }
    return error instanceof Error ? error.message : "Không tải được nhật ký"
}

function LogLine({ entry }: { entry: MatchLogItem }) {
    const label = ACTION_LABELS[entry.action] ?? entry.action
    // The actor speaks first; a draft has no actor, so its subject is the player
    // it belongs to — and then the target is not repeated in parentheses.
    const subject = entry.actorName ?? entry.targetName
    const target = entry.actorName !== null ? entry.targetName : null
    const question = entry.questionRef
        ? `Câu ${entry.questionRef.order}: ${entry.questionRef.text}`
        : null

    return (
        <li
            className="flex items-baseline gap-[0.4cqw] whitespace-nowrap py-[0.12cqw]"
            style={{ fontSize: pt(TYPE.meta), ...DECK_PAD }}
        >
            <time className="shrink-0 tabular-nums text-muted-foreground" dateTime={entry.at}>
                {timeOf(entry.at)}
            </time>
            <span className="min-w-0 truncate">
                {subject !== null && (
                    <span className="font-medium text-foreground">{subject}</span>
                )}
                {subject !== null && " — "}
                {label}
                {target !== null && ` (${target})`}
                {question !== null && <span className="text-muted-foreground">{` · ${question}`}</span>}
            </span>
        </li>
    )
}

export function MatchLogPanel({ matchId }: { matchId: string }) {
    const log = useMatchAuditLog(matchId)
    const listRef = useRef<HTMLOListElement>(null)
    const items = log.data?.items ?? []
    const newestId = items[0]?.id ?? null

    // Newest first: every new entry lands at the top, so bring the top into view.
    useEffect(() => {
        if (newestId === null) return
        if (listRef.current) listRef.current.scrollTop = 0
    }, [newestId])

    let body: ReactNode
    if (log.isPending) {
        body = (
            <p role="status" className="text-muted-foreground" style={{ fontSize: pt(TYPE.meta), ...DECK_PAD }}>
                Đang tải nhật ký…
            </p>
        )
    } else if (log.error) {
        body = (
            <p role="alert" className="font-medium text-destructive" style={{ fontSize: pt(TYPE.meta), ...DECK_PAD }}>
                {errorTextOf(log.error)}
            </p>
        )
    } else if (items.length === 0) {
        body = (
            <p className="text-muted-foreground" style={{ fontSize: pt(TYPE.meta), ...DECK_PAD }}>
                Chưa có nhật ký nào trong trận này.
            </p>
        )
    } else {
        body = (
            <ol ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
                {items.map((entry) => (
                    <LogLine key={entry.id} entry={entry} />
                ))}
            </ol>
        )
    }

    return (
        <section
            aria-label="Nhật ký trận đấu"
            className="flex min-h-0 flex-1 flex-col gap-[0.5cqw]"
        >
            <h3
                className="shrink-0 font-display font-bold uppercase leading-none text-muted-foreground"
                style={{ fontSize: pt(TYPE.label), ...DECK_PAD }}
            >
                Nhật ký trận đấu
            </h3>
            {body}
        </section>
    )
}
