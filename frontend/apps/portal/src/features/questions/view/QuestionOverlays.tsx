import { AddToMatchDialog } from "./AddToMatchDialog"
import { ArchiveConfirmDialog } from "./ArchiveConfirmDialog"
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

            <ArchiveConfirmDialog
                row={model.confirming}
                error={model.confirmError}
                pending={model.archivePending}
                onCancel={() => model.setConfirming(null)}
                onConfirm={model.confirmArchive}
            />

            {model.addRows !== null && (
                <AddToMatchDialog rows={model.addRows} onClose={() => model.setAddRows(null)} />
            )}
        </>
    )
}
