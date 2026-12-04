import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { api, type PageResult } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import { useTournament, type MatchDetail, type MatchSummary } from "@/lib/tournament"
import { BUCKET_TAGS, TABS, bucketOfRow, bucketize } from "./catalogue"
import type { BankRow } from "./types"
import { useBankPicker } from "./use-bank-picker"
import { useComposeDraft } from "./use-compose-draft"
import { useSurfaceNotices } from "./use-surface-notices"

export function useMatchQuestionSurface({
    tournamentId,
    match,
}: {
    tournamentId: string
    match: MatchSummary
}) {
    const { data: tournament } = useTournament(tournamentId)
    const questions = match.questions
    const original = bucketize(questions)

    const notices = useSurfaceNotices()
    const [tabId, setTabId] = useState(TABS[0].id)

    const detail = useQuery({
        queryKey: ["match-detail", tournamentId, match.id],
        queryFn: () =>
            api<MatchDetail>(`/portal/tournaments/${tournamentId}/matches/${match.id}`),
        staleTime: 15_000,
    })
    const lastEvent = detail.data?.assemblyEvents?.[0]

    const compose = useComposeDraft({ tournamentId, match, original, detail, notices })
    const picker = useBankPicker({ tournamentId, tabId, editable: compose.editable })

    const [pendingAdd] = useState<string | null>(() => {
        if (typeof window === "undefined") return null
        return new URLSearchParams(window.location.search).get("add")
    })
    const addStartedRef = useRef(false)

    const { insertRow, setDraft } = compose

    const handleAdd = (sourceId: string, bucket: string, index: number) => {
        if (compose.draft === null) return
        const row = picker.pickerRows.find((candidate) => candidate.id === sourceId)
        if (!row) return

        const ownBucket = bucketOfRow(row)
        if (ownBucket && ownBucket !== bucket) {
            notices.patch({ flash: `Câu này thuộc nhóm ${ownBucket} — không vào được ${bucket}.` })
            return
        }

        void insertRow(row, bucket, index).catch((error) =>
            notices.patch({ flash: errorMessage(error) })
        )
    }

    useEffect(() => {
        if (!pendingAdd || addStartedRef.current) return
        addStartedRef.current = true

        const clearParam = () => {
            window.history.replaceState(null, "", window.location.pathname + window.location.hash)
        }
        const ids = pendingAdd
            .split(",")
            .map((id) => id.trim())
            .filter(Boolean)
        if (ids.length === 0) {
            clearParam()
            return
        }

        void (async () => {
            if (match.status !== "UPCOMING") {
                notices.patch({ flash: "Trận không còn UPCOMING — không thêm được câu mới." })
                clearParam()
                return
            }
            try {
                const page = await api<PageResult<BankRow>>(
                    `/portal/questions?${new URLSearchParams({
                        ids: ids.join(","),
                        limit: "50",
                        offset: "0",
                    }).toString()}`
                )
                const placed: Array<{ row: BankRow; bucket: string }> = []
                const skipped: string[] = []
                for (const row of page.items) {
                    const bucket = bucketOfRow(row)
                    if (bucket && BUCKET_TAGS.has(bucket)) placed.push({ row, bucket })
                    else skipped.push(row.questionText || row.id)
                }
                if (placed.length === 0) {
                    let skipFlash = "Không tìm thấy câu cần thêm."
                    if (skipped.length > 0) skipFlash = "Câu chưa gán nhóm — gán nhóm trước khi thêm vào trận."
                    notices.patch({ flash: skipFlash })
                    return
                }

                setDraft(original.groups)
                for (const placedRow of placed) {
                    const tabDef = TABS.find((candidate) =>
                        candidate.groups.some((group) => group.bucket === placedRow.bucket)
                    )
                    if (tabDef) setTabId(tabDef.id)
                    await insertRow(placedRow.row, placedRow.bucket, Number.MAX_SAFE_INTEGER)
                }
                notices.patch({ notice: `Đã thêm ${placed.length} câu — tự lưu sau thao tác.` })
                if (skipped.length > 0) {
                    notices.patch({ flash: `${skipped.length} câu bỏ qua vì chưa gán nhóm.` })
                }
            } catch (error) {
                notices.patch({ flash: errorMessage(error) })
            } finally {
                clearParam()
            }
        })()
    }, [pendingAdd, match.status, questions, insertRow, notices, original, setDraft])

    const tab = TABS.find((candidate) => candidate.id === tabId) ?? TABS[0]

    let boardCls = "grid gap-4"
    if (compose.editable) boardCls = "grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"

    return {
        match,
        tab,
        tabId,
        setTabId,
        rules: tournament?.roundRules,
        lastEvent,
        boardCls,
        notices,
        compose,
        picker,
        handleAdd,
    }
}

export type MatchQuestionSurfaceModel = ReturnType<typeof useMatchQuestionSurface>
