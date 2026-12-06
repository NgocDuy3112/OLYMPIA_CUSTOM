import { useCallback, useEffect, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { invalidateQuestionAssignments } from "@/features/questions/model/invalidate"
import { arrayMove } from "@dnd-kit/sortable"
import { ApiError, api, type PageResult } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import type { MatchDetail, MatchSummary } from "@/lib/tournament"
import { ALL_GROUPS, badgeOfRow } from "./catalogue"
import { diffCount, flatten, spliceInto } from "./draft"
import type { BankRow, Entry } from "./types"
import type { SurfaceNotices } from "./use-surface-notices"

const AUTOSAVE_MS = 750

export interface ComposeDraftInput {
    tournamentId: string
    match: MatchSummary
    original: { groups: Record<string, Entry[]>; unplaced: Entry[] }
    detail: { data: MatchDetail | undefined }
    notices: SurfaceNotices
}

export function useComposeDraft({ tournamentId, match, original, detail, notices }: ComposeDraftInput) {
    const queryClient = useQueryClient()
    const [draft, setDraft] = useState<Record<string, Entry[]> | null>(null)

    const editable = draft !== null
    const shown = draft ?? original.groups

    const currentFlat = flatten(shown)
    const originalFlat = flatten(original.groups)
    const changes = diffCount(currentFlat, originalFlat)
    const duplicateInGroup = ALL_GROUPS.some((group) => {
        const entries = shown[group.bucket] ?? []
        return new Set(entries.map((entry) => entry.sourceId)).size !== entries.length
    })

    let saveReason: string | null = null
    if (detail.data === undefined) saveReason = "Đang tải revision hiện tại của trận."
    if (changes === 0) saveReason = "Chưa có thay đổi."
    if (duplicateInGroup) saveReason = "Trùng một câu trong cùng nhóm — gỡ trước khi lưu."

    const buildPatchEntries = (): Array<Omit<Entry, "questionText" | "kind" | "badge" | "position"> & { position?: number }> => {
        const source = draft ?? original.groups
        const grouped = flatten(source).map((entry) => {
            const item: { roundId: string; turnId: string; sourceId: string; points?: number } = {
                roundId: entry.roundId,
                turnId: entry.turnId,
                sourceId: entry.sourceId,
            }
            if (entry.points !== undefined) item.points = entry.points
            return item
        })
        const rest = original.unplaced.map((entry) => {
            const item: { roundId: string; turnId: string; sourceId: string; points?: number; position?: number } = {
                roundId: entry.roundId,
                turnId: entry.turnId,
                sourceId: entry.sourceId,
            }
            if (entry.points !== undefined) item.points = entry.points
            if (entry.position !== undefined) item.position = entry.position
            return item
        })
        return [...grouped, ...rest]
    }

    const closeAfterSaveRef = useRef(false)

    const save = useMutation({
        mutationFn: () => {
            if (detail.data === undefined) {
                throw new Error("Đang tải revision hiện tại của trận.")
            }
            return api<{ assemblyRevision: number }>(
                `/portal/tournaments/${tournamentId}/matches/${match.id}/assemble`,
                {
                    method: "PATCH",
                    body: JSON.stringify({
                        questions: buildPatchEntries(),
                        baseRevision: detail.data.assemblyRevision,
                    }),
                }
            )
        },
        onSuccess: (result) => {
            if (closeAfterSaveRef.current) {
                closeAfterSaveRef.current = false
                setDraft(null)
            }
            notices.patch({
                conflict: null,
                notice: `Đã lưu — revision ${result.assemblyRevision}.`,
            })
            // Questions leave and enter this match here too: the bank's assignment chips
            // are stale until it is told.
            invalidateQuestionAssignments(queryClient)
            void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
            void queryClient.invalidateQueries({
                queryKey: ["match-detail", tournamentId, match.id],
            })
        },
        onError: (error) => {
            closeAfterSaveRef.current = false
            if (error instanceof ApiError && error.code === "CONFLICT") {
                notices.patch({ conflict: error.message })
                void queryClient.invalidateQueries({ queryKey: ["matches", tournamentId] })
            }
        },
    })

    const saveRef = useRef(save)
    useEffect(() => {
        saveRef.current = save
    }, [save])

    const pendingWork = draft !== null && changes > 0 && saveReason === null && !notices.conflict

    useEffect(() => {
        if (!pendingWork || save.isPending) return
        const timer = setTimeout(() => saveRef.current.mutate(), AUTOSAVE_MS)
        return () => clearTimeout(timer)
    }, [pendingWork, save.isPending, changes])

    const enterCompose = () => {
        setDraft(original.groups)
        notices.clear()
    }

    const insertRow = useCallback(
        async (row: BankRow, targetBucket: string, index: number): Promise<void> => {
            const group = ALL_GROUPS.find((candidate) => candidate.bucket === targetBucket)
            if (!group) return

            const base: Entry = {
                roundId: group.roundId,
                turnId: group.turnId,
                sourceId: row.id,
                questionText: row.questionText,
                kind: row.kind,
                keywordId: row.keywordId ?? null,
                badge: badgeOfRow(row),
            }
            if (group.points !== undefined) base.points = group.points

            let entries: Entry[] = [base]
            if (targetBucket === "giai-ma" && row.kind === "KEYWORD") {
                const hints = await api<PageResult<BankRow>>(
                    `/portal/questions?${new URLSearchParams({
                        kind: "TEXT",
                        keywordId: row.id,
                        limit: "100",
                        offset: "0",
                    }).toString()}`
                )
                entries = [
                    base,
                    ...hints.items.map((hint) => ({
                        roundId: group.roundId,
                        turnId: group.turnId,
                        sourceId: hint.id,
                        questionText: hint.questionText,
                        kind: "TEXT",
                        keywordId: hint.keywordId ?? row.id,
                        badge: "Gợi ý",
                    })),
                ]
            }

            setDraft((current) => {
                if (!current) return current
                return {
                    ...current,
                    [targetBucket]: spliceInto(current[targetBucket] ?? [], index, entries),
                }
            })
        },
        [setDraft]
    )

    const handleReorder = (bucket: string, from: number, to: number) => {
        setDraft((current) => {
            if (!current) return current
            return { ...current, [bucket]: arrayMove(current[bucket] ?? [], from, to) }
        })
    }

    const handleRemove = (bucket: string, rowId: string) => {
        setDraft((current) => {
            if (!current) return current
            const entries = current[bucket] ?? []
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
            if (index < 0) return current

            const removed = entries[index]
            let next = entries.filter((_, i) => i !== index)
            if (removed.kind === "KEYWORD") next = entries.filter((entry) => entry.kind !== "TEXT")
            return { ...current, [bucket]: next }
        })
    }

    const leaveCompose = () => {
        if (draft !== null && changes > 0 && saveReason === null && !notices.conflict) {
            closeAfterSaveRef.current = true
            save.mutate()
            return
        }
        if (notices.conflict) return
        setDraft(null)
        notices.clear()
    }

    let saveError: string | null = null
    if (save.isError) {
        const failure = save.error
        if (!(failure instanceof ApiError && failure.code === "CONFLICT")) {
            saveError = errorMessage(failure)
        }
    }

    let statusText = saveReason ?? "Đang chờ tự lưu…"
    if (changes === 0) statusText = "✓ đã đồng bộ"
    if (notices.conflict) statusText = "Bản nháp chờ bạn ghi đè"
    if (save.isPending) statusText = "Đang tự lưu…"

    return {
        draft,
        setDraft,
        shown,
        unplaced: original.unplaced,
        editable,
        changes,
        saveReason,
        saveError,
        statusText,
        enterCompose,
        leaveCompose,
        insertRow,
        handleReorder,
        handleRemove,
        save,
    }
}
