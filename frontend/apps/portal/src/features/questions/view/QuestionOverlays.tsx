import { AddToMatchDialog } from "./AddToMatchDialog"
import { DeleteConfirmDialog } from "./DeleteConfirmDialog"
import { InspectorDrawer } from "./InspectorDrawer"
import { QuestionDialog } from "./QuestionDialog"
import type { QuestionsPageModel } from "../model/use-questions-page"

export function QuestionOverlays({ model }: { model: QuestionsPageModel }) {
    const { editor } = model

    return (
        <>
            {editor.open && (
                <QuestionDialog
                    key={editor.row?.id ?? "new"}
                    row={editor.row}
                    presetKeywordId={editor.presetKeywordId}
                    bucket={editor.bucket}
                    open={editor.open}
                    onClose={model.closeEditor}
                />
            )}

            {model.previewing && (
                <InspectorDrawer row={model.previewing} onClose={() => model.setPreviewing(null)} />
            )}

            <DeleteConfirmDialog
                row={model.confirming}
                error={model.confirmError}
                pending={model.deletePending}
                onCancel={() => model.setConfirming(null)}
                onConfirm={model.confirmDelete}
            />

            {model.addRows !== null && (
                <AddToMatchDialog
                    rows={model.addRows}
                    onClose={() => model.setAddRows(null)}
                    onDone={model.clearSelection}
                />
            )}
        </>
    )
}
