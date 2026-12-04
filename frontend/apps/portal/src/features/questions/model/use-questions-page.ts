import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ApiError, api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import { useMe } from "@/lib/session"
import { bulkFlashOf, isBulkReport, type BulkInput, type BulkReport } from "./bulk"
import { activeTab } from "./catalogue"
import { useQuestionDialogs } from "./use-question-dialogs"
import { useQuestionFilters } from "./use-question-filters"
import { useQuestionList } from "./use-question-list"
import { useQuestionSelection } from "./use-question-selection"
import type { BankQuestion, Paged, Status } from "./types"

const invalidateList = (queryClient: ReturnType<typeof useQueryClient>) => {
    void queryClient.invalidateQueries({ queryKey: ["questions"] })
    void queryClient.invalidateQueries({ queryKey: ["bucket-counts"] })
    void queryClient.invalidateQueries({ queryKey: ["keyword-hints"] })
}

export function useQuestionsPage() {
    const queryClient = useQueryClient()
    const { data: me } = useMe()

    const filters = useQuestionFilters()
    const dialogs = useQuestionDialogs()
    const selection = useQuestionSelection()
    const { list, counts } = useQuestionList(filters.state)

    const transition = useMutation({
        mutationFn: (input: { id: string; to: Status }) =>
            api(`/portal/questions/${input.id}/status`, { method: "PATCH", body: JSON.stringify({ status: input.to }) }),
        onMutate: async (input) => {
            await queryClient.cancelQueries({ queryKey: ["questions"] })
            const previous = queryClient.getQueriesData<Paged>({ queryKey: ["questions"] })
            queryClient.setQueriesData<Paged>({ queryKey: ["questions"] }, (data) => {
                if (!data) return data
                return {
                    ...data,
                    items: data.items.map((row) =>
                        row.id === input.id ? { ...row, status: input.to } : row
                    ),
                }
            })
            return { previous }
        },
        onSuccess: (_question, input) => {
            // The row just changed under the operator's cursor: drop its tick so the
            // next bulk action does not pick it up again.
            selection.deselect(input.id)
            dialogs.setFlash(null)
            dialogs.setConfirming(null)
            void queryClient.invalidateQueries({ queryKey: ["questions"] })
            void queryClient.invalidateQueries({ queryKey: ["bucket-counts"] })
            void queryClient.invalidateQueries({ queryKey: ["keyword-hints"] })
        },
        onError: (cause, input, context) => {
            for (const [key, data] of context?.previous ?? []) queryClient.setQueryData(key, data)
            dialogs.setFlash({ id: input.id, message: errorMessage(cause) })
        },
    })

    const remove = useMutation({
        mutationFn: (id: string) => api<void>(`/portal/questions/${id}`, { method: "DELETE" }),
        onSuccess: (_result, id) => {
            selection.deselect(id)
            dialogs.setFlash(null)
            dialogs.setConfirming(null)
            void queryClient.invalidateQueries({ queryKey: ["questions"] })
            void queryClient.invalidateQueries({ queryKey: ["bucket-counts"] })
            void queryClient.invalidateQueries({ queryKey: ["keyword-hints"] })
        },
        onError: (cause, id) => dialogs.setFlash({ id, message: errorMessage(cause) }),
    })

    const bulk = useMutation({
        mutationFn: (input: BulkInput) =>
            api<BulkReport>("/portal/questions/bulk", {
                method: "POST",
                body: JSON.stringify(input),
            }),
        onSuccess: (report, input) => {
            dialogs.setBulkFlash(bulkFlashOf(input, report))
        },
        onError: (cause, input) => {
            if (cause instanceof ApiError && isBulkReport(cause.body)) {
                dialogs.setBulkFlash(bulkFlashOf(input, cause.body))
                return
            }
            dialogs.setBulkFlash(errorMessage(cause))
        },
        // Whichever way it ended, the rows it touched are done: leaving them ticked
        // would feed the same questions into the next bulk action.
        onSettled: () => {
            selection.clearSelection()
            invalidateList(queryClient)
        },
    })

    const rows = list.data?.items ?? []
    const isAdmin = me?.role === "ADMIN"

    const requestTransition = (row: BankQuestion, to: Status) => {
        transition.mutate({ id: row.id, to })
    }

    const requestDelete = (row: BankQuestion) => {
        remove.reset()
        dialogs.setConfirming(row)
    }

    const addHint = (keywordId: string, openDialog = true) => {
        filters.update({ tab: "giai-ma" })
        if (openDialog) dialogs.openHint(keywordId)
    }

    const runBulk = (input: BulkInput) => {
        dialogs.setBulkFlash(null)
        bulk.mutate(input)
    }

    const emptyDescription = () => {
        if (filters.searchInput.trim() || filters.state.status !== "ALL") {
            return "Nới bộ lọc, hoặc tạo câu đầu tiên."
        }
        return `Chưa có câu nào ở tab ${activeTab(filters.state.tab).label} — thêm câu đầu tiên.`
    }

    let confirmError: string | null = null
    if (dialogs.confirming && remove.isError) confirmError = errorMessage(remove.error)

    return {
        state: filters.state,
        searchInput: filters.searchInput,
        setSearchInput: filters.setSearchInput,
        update: filters.update,
        searchNow: filters.searchNow,
        tab: activeTab(filters.state.tab),
        list,
        counts,
        rows,
        isAdmin,
        emptyDescription,
        transitionPending: transition.isPending,
        requestTransition,
        deletePending: remove.isPending,
        confirmError,
        requestDelete,
        confirmDelete: () => {
            if (dialogs.confirming) remove.mutate(dialogs.confirming.id)
        },
        ...dialogs,
        ...selection,
        addHint,
        bulkBusy: bulk.isPending,
        bulkStatus: (to: Status) => runBulk({ action: "status", ids: [...selection.selected.keys()], status: to }),
        bulkDuplicate: () => runBulk({ action: "duplicate", ids: [...selection.selected.keys()] }),
    }
}

export type QuestionsPageModel = ReturnType<typeof useQuestionsPage>
