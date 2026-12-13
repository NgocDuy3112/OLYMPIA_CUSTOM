import { useEffect, useRef, type ReactNode } from "react";
import { ApiError } from "@shared/lib/api";
import { useMatchAuditLog } from "@shared/http/match-log";
import { DECK_PAD, TYPE, pt } from "@shared/deck/geometry";
import type { MatchLogItem } from "@shared/wire/match-log";
import { ACTION_LABELS } from "./action-labels";
import { PlayerLogDialog } from "@/features/player-log/PlayerLogDialog";

function timeOf(at: string, withMs = false): string {
  const date = new Date(at);
  const base = date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  if (!withMs) return base;
  return `${base}.${String(date.getMilliseconds()).padStart(3, "0")}`;
}

function answerOf(details: unknown): string | null {
  if (typeof details !== "object" || details === null) return null;
  const answer = (details as Record<string, unknown>).answer;
  return typeof answer === "string" && answer !== "" ? answer : null;
}

function errorTextOf(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403 || error.status === 409)
      return "Không có quyền xem nhật ký";
    if (error.status === 404) return "Không tìm thấy trận đấu";
    return error.message;
  }
  return error instanceof Error ? error.message : "Không tải được nhật ký";
}

function LogLine({ entry }: { entry: MatchLogItem }) {
  const label = ACTION_LABELS[entry.action] ?? entry.action;
  const subject = entry.actorName ?? entry.targetName;
  const target = entry.actorName !== null ? entry.targetName : null;
  const isDraft = entry.action === "answer_drafted";
  const answer = isDraft ? answerOf(entry.details) : null;
  const question = entry.questionRef
    ? isDraft
      ? `Câu ${entry.questionRef.order}`
      : `Câu ${entry.questionRef.order}: ${entry.questionRef.text}`
    : null;

  return (
    <li
      className="flex items-baseline gap-[0.4cqw] whitespace-nowrap py-[0.12cqw]"
      style={{ fontSize: pt(TYPE.meta), ...DECK_PAD }}
    >
      <time
        className="shrink-0 tabular-nums text-muted-foreground"
        dateTime={entry.at}
      >
        {timeOf(entry.at, isDraft)}
      </time>
      <span className="min-w-0 truncate">
        {subject !== null && (
          <span className="font-medium text-foreground">{subject}</span>
        )}
        {subject !== null && " — "}
        {label}
        {answer !== null && `: ${answer}`}
        {target !== null && ` (${target})`}
        {question !== null && (
          <span className="text-muted-foreground">{` · ${question}`}</span>
        )}
      </span>
    </li>
  );
}

export function MatchLogPanel({ matchId, tournamentId, seats, live }: {
  matchId: string;
  tournamentId?: string;
  seats?: Array<{ id: string; name?: string }>;
  live?: boolean;
}) {
  const log = useMatchAuditLog(matchId);
  const listRef = useRef<HTMLOListElement>(null);
  const items = log.data?.items ?? [];
  const newestId = items[0]?.id ?? null;

  useEffect(() => {
    if (newestId === null) return;
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [newestId]);

  let body: ReactNode;
  if (log.isPending) {
    body = (
      <p
        role="status"
        className="text-muted-foreground"
        style={{ fontSize: pt(TYPE.meta), ...DECK_PAD }}
      >
        Đang tải nhật ký…
      </p>
    );
  } else if (log.error) {
    body = (
      <p
        role="alert"
        className="font-medium text-destructive"
        style={{ fontSize: pt(TYPE.meta), ...DECK_PAD }}
      >
        {errorTextOf(log.error)}
      </p>
    );
  } else if (items.length === 0) {
    body = (
      <p
        className="text-muted-foreground"
        style={{ fontSize: pt(TYPE.meta), ...DECK_PAD }}
      >
        Chưa có nhật ký nào trong trận này.
      </p>
    );
  } else {
    body = (
      <ol ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
        {items.map((entry) => (
          <LogLine key={entry.id} entry={entry} />
        ))}
      </ol>
    );
  }

  return (
    <section
      aria-label="Nhật ký trận đấu"
      className="flex min-h-0 flex-1 flex-col gap-[0.5cqw]"
    >
      {tournamentId && seats && (
        <div className="flex items-center justify-end px-[0.5cqw]">
          <PlayerLogDialog
            tournamentId={tournamentId}
            matchId={matchId}
            seats={seats}
            live={live === true}
          />
        </div>
      )}
      {body}
    </section>
  );
}
