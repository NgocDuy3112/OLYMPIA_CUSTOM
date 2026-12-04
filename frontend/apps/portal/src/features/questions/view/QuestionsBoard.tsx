import { FileText } from "lucide-react"
import { errorMessage } from "@shared/lib/error-text"
import { EmptyState, ErrorPanel, ListSkeleton } from "@/components/page"
import { GroupList } from "./GroupList"
import { Pagination } from "./Pagination"
import type { QuestionsPageModel } from "../model/use-questions-page"

export function QuestionsBoard({ model }: { model: QuestionsPageModel }) {
    const { list, rows } = model

    return (
        <>
            {list.isPending && <ListSkeleton />}
            {list.isError && <ErrorPanel message={errorMessage(list.error)} />}

            {list.data && rows.length === 0 && (
                <EmptyState
                    icon={FileText}
                    title="Không có câu nào khớp"
                    description={model.emptyDescription()}
                />
            )}

            {list.data && rows.length > 0 && (
                <GroupList
                    tab={model.tab}
                    rows={rows}
                    counts={model.counts.data}
                    selected={model.selected}
                    onToggleSelect={model.toggleSelect}
                    isAdmin={model.isAdmin}
                    busy={model.transitionPending}
                    flash={model.flash}
                    onEdit={model.openEdit}
                    onPreview={model.setPreviewing}
                    onTransition={model.requestTransition}
                    onDelete={model.requestDelete}
                    onAdded={(row) => model.deselect(row.id)}
                    onAdd={(bucket) => model.openNew(bucket)}
                    onAddHint={model.addHint}
                />
            )}

            {list.data && (
                <Pagination
                    total={list.data.total}
                    page={model.state.page}
                    busy={list.isFetching}
                    onChange={(page) => model.update({ page })}
                />
            )}
        </>
    )
}
