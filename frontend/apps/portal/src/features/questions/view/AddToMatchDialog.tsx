import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { X } from "lucide-react"
import { ApiError, api } from "@shared/lib/api"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import { useMatches, type MatchDetail } from "@/lib/tournament"
import { useTournaments } from "@/lib/tournaments"
import {
    ALL_GROUPS,
    entryFromFrozen,
} from "@/features/match-question/model"
import { bucketOf } from "../model"
import { invalidateQuestionAssignments } from "../model/invalidate"
import { errorMessage } from "@shared/lib/error-text"
import type { BankQuestion } from "../model"

interface UsageItem {
    id: string
    tournamentId: string
    label: string
    stageId: string
    status: string
}

function RowUsage({ id }: { id: string }) {
    const usage = useQuery({
        queryKey: ["question-usage", id],
        queryFn: () => api<{ items: UsageItem[] }>(`/portal/questions/${id}/usage`),
        staleTime: 15_000,
    })
    if (usage.isPending) {
        return <span className="text-[11px] text-muted-foreground">Đang kiểm tra…</span>
    }
    if (usage.isError) {
        return <span className="text-[11px] text-destructive">{errorMessage(usage.error)}</span>
    }
    const items = usage.data?.items ?? []
    if (items.length === 0) {
        return <span className="text-[11px] text-muted-foreground">Chưa gán trận</span>
    }
    const shown = items.slice(0, 2)
    return (
        <span className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
            Đã gán:
            {shown.map((item) => (
                <span
                    key={item.id}
                    className="max-w-40 truncate rounded border px-1.5 py-px"
                    title={`${item.label} · ${item.status}`}
                >
                    {item.label}
                </span>
            ))}
            {items.length > shown.length && <span>+{items.length - shown.length}</span>}
        </span>
    )
}

export function AddToMatchDialog({ rows, onClose, onDone }: {
    rows: BankQuestion[] | null
    onClose: () => void
    /** The rows are in the match now — the caller drops them from whatever it had ticked. */
    onDone?: () => void
}) {
    const tournaments = useTournaments({ limit: 50 })
    const [tournamentId, setTournamentId] = useState("")
    const [matchId, setMatchId] = useState("")
    const [submitError, setSubmitError] = useState<string | null>(null)
    const matches = useMatches(tournamentId)
    const queryClient = useQueryClient()
    const upcoming = (matches.data?.items ?? []).filter((match) => match.status === "UPCOMING")
    const match = (matches.data?.items ?? []).find((candidate) => candidate.id === matchId) ?? null
    const detail = useQuery({
        queryKey: ["match-detail", tournamentId, matchId],
        queryFn: () =>
            api<MatchDetail>(`/portal/tournaments/${tournamentId}/matches/${matchId}`),
        enabled: Boolean(tournamentId && matchId),
        staleTime: 15_000,
    })
    const unmapped = (rows ?? []).filter((row) => {
        const bucket = bucketOf(row)
        if (!bucket) return true
        return !ALL_GROUPS.some((group) => group.bucket === bucket)
    })
    const addable = (rows ?? []).filter((row) => bucketOf(row))

    const save = useMutation({
        mutationFn: () => {
            if (detail.data === undefined) {
                throw new Error("Đang tải revision hiện tại của trận.")
            }
            const kept = (match?.questions ?? []).map((question) => entryFromFrozen(question)).map((entry) => {
                const item: { roundId: string; turnId: string; sourceId: string; points?: number } = {
                    roundId: entry.roundId,
                    turnId: entry.turnId,
                    sourceId: entry.sourceId,
                }
                if (entry.points !== undefined) item.points = entry.points
                return item
            })
            const added: Array<{ roundId: string; turnId: string; sourceId: string; points?: number }> = []
            for (const row of rows ?? []) {
                const bucket = bucketOf(row)
                const group = ALL_GROUPS.find((candidate) => candidate.bucket === bucket)
                if (!group) continue
                const item: { roundId: string; turnId: string; sourceId: string; points?: number } = {
                    roundId: group.roundId,
                    turnId: group.turnId,
                    sourceId: row.id,
                }
                if (group.points !== undefined) item.points = group.points
                added.push(item)
            }
            return api<{ assemblyRevision: number }>(
                `/portal/tournaments/${tournamentId}/matches/${matchId}/assemble`,
                {
                    method: "PATCH",
                    body: JSON.stringify({
                        questions: [...kept, ...added],
                        baseRevision: detail.data.assemblyRevision,
                    }),
                }
            )
        },
        retry: false,
        onSuccess: () => {
            setSubmitError(null)
            // The bank rows carry the "Trận đã gán" chips: a question just assigned has to
            // say so the moment the dialog closes, not on the next reload.
            invalidateQuestionAssignments(queryClient)
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
            void queryClient.invalidateQueries({
                queryKey: ["match-detail", tournamentId, matchId],
            })
            onDone?.()
            onClose()
        },
        onError: (error) => {
            if (error instanceof ApiError && error.code === "CONFLICT") {
                setSubmitError("Trận đã đổi revision mới — tải lại danh sách trận rồi thử lại.")
                return
            }
            setSubmitError(errorMessage(error))
        },
    })

    if (!rows || rows.length === 0) return null

    const ready = Boolean(tournamentId && matchId && detail.data && addable.length > 0)
    let matchPlaceholder = "— chọn trận —"
    if (matches.isPending) matchPlaceholder = "Đang tải…"
    const submit = () => {
        if (!ready || save.isPending) return
        setSubmitError(null)
        save.mutate()
    }

    return (
        <Dialog
            open
            onOpenChange={(next) => {
                if (next) return
                if (save.isPending) return
                onClose()
            }}
        >
            <DialogContent className="max-h-[85vh] overflow-hidden sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Thêm {rows.length} câu vào trận</DialogTitle>
                    <DialogDescription>
                        Chọn giải rồi chọn trận sắp diễn ra. Câu đã nằm trong trận khác vẫn
                        thêm được — trận đó giữ bản sao riêng.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex min-h-0 flex-col gap-3">
                    <ul
                        aria-label="Các câu sẽ thêm"
                        className="max-h-[38vh] divide-y overflow-y-auto rounded-lg border"
                    >
                        {rows.map((row) => {
                            const mapped = Boolean(bucketOf(row))
                            let lineCls = "text-sm leading-snug"
                            if (!mapped) lineCls += " text-muted-foreground line-through"
                            return (
                                <li key={row.id} className="grid gap-1 px-3 py-2">
                                    <span className={lineCls} title={row.questionText}>
                                        {row.questionText}
                                    </span>
                                    {mapped ? (
                                        <RowUsage id={row.id} />
                                    ) : (
                                        <span className="text-[11px] text-amber-600 dark:text-amber-500">
                                            Không thuộc nhóm câu nào — sẽ bị bỏ qua
                                        </span>
                                    )}
                                </li>
                            )
                        })}
                    </ul>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1 text-sm">
                            Giải đấu
                            <select
                                value={tournamentId}
                                onChange={(event) => {
                                    setTournamentId(event.target.value)
                                    setMatchId("")
                                }}
                                className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
                            >
                                <option value="">— chọn giải —</option>
                                {(tournaments.data?.items ?? []).map((tournament) => (
                                    <option key={tournament.id} value={tournament.id}>
                                        {tournament.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="grid gap-1 text-sm">
                            Trận UPCOMING
                            <select
                                value={matchId}
                                onChange={(event) => setMatchId(event.target.value)}
                                disabled={!tournamentId || matches.isPending}
                                className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
                            >
                                <option value="">
                                    {matchPlaceholder}
                                </option>
                                {upcoming.map((candidate) => (
                                    <option key={candidate.id} value={candidate.id}>
                                        {candidate.label} · {candidate.stageId} · slot {candidate.slot ?? "—"}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                    {tournamentId && !matches.isPending && upcoming.length === 0 && (
                        <p className="text-xs text-amber-600 dark:text-amber-500">
                            Giải này chưa có trận UPCOMING nào.
                        </p>
                    )}
                    {unmapped.length > 0 && (
                        <p className="text-xs text-amber-600 dark:text-amber-500">
                            {unmapped.length} câu chưa thuộc nhóm nào của app sẽ bị bỏ qua.
                        </p>
                    )}
                    {submitError && (
                        <p className="text-xs text-destructive">{submitError}</p>
                    )}
                </div>
                <DialogFooter>
                    <Button
                        variant="outline"
                        aria-label="Hủy"
                        title="Hủy"
                        onClick={onClose}
                    >
                        <X className="size-4" aria-hidden />
                        Hủy
                    </Button>
                    <Button
                        aria-label="Thêm vào trận"
                        title="Thêm vào trận"
                        onClick={submit}
                        disabled={!ready || save.isPending}
                    >
                        {save.isPending ? "Đang thêm…" : `Thêm ${addable.length} câu`}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
