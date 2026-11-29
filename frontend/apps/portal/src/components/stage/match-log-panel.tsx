import { useEffect, useRef, type ReactNode } from "react"
import { ApiError } from "@shared/lib/api"
import { useMatchAuditLog } from "@shared/http/match-log"
import { DECK_PAD, TYPE, pt } from "@shared/deck/geometry"
import type { MatchLogItem } from "@shared/wire/match-log"

/** Verified against the actions the backend really writes (LiveAction.Describe,
 *  DraftAuditStore, MatchStatusChange, MatchRoutes, MatchCodesService, TieBreakRoutes).
 *  Anything outside this table keeps its raw action name. */
const ACTION_LABELS: Record<string, string> = {
    PICK: "Chọn câu hỏi",
    BUZZ: "Bấm chuông",
    POWER: "Dùng quyền trợ giúp",
    answer_drafted: "Gửi đáp án",
    answer_judged: "Chấm đáp án",
    answers_judged: "Chấm nhiều đáp án",
    answer_revealed: "Hiện đáp án",
    answer_regraded: "Chấm lại đáp án",
    answer_verdict_changed: "Đổi kết quả chấm",
    ve_dich_resolved: "Xử lý Về đích",
    score_adjusted: "Điều chỉnh điểm",
    console_error: "Lỗi thao tác",
    match_started: "Bắt đầu trận",
    match_ended: "Kết thúc trận",
    match_results_saved: "Lưu kết quả trận",
    match_config_updated: "Sửa cấu hình trận",
    match_announced: "Thông báo trận",
    seat_claimed: "Nhận ghế",
    seat_ejected: "Văng khỏi ghế",
    code_rotated: "Đổi mã phòng",
    tiebreak_started: "Bắt đầu câu hỏi phụ",
    tiebreak_opened: "Mở chuông phụ",
    tiebreak_judged: "Chấm câu hỏi phụ",
    tiebreak_advanced: "Chuyển câu hỏi phụ",
    tiebreak_ended: "Kết thúc câu hỏi phụ",
}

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
