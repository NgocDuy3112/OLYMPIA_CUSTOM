import { Plus } from "lucide-react"
import { Button } from "@shared/ui/button"
import { Page, PageHeader } from "@/components/page"
import { useQuestionsPage } from "../features/questions/model/use-questions-page"
import { BulkActionBar } from "../features/questions/view/BulkActionBar"
import { QuestionOverlays } from "../features/questions/view/QuestionOverlays"
import { QuestionsBoard } from "../features/questions/view/QuestionsBoard"
import { QuestionsToolbar } from "../features/questions/view/QuestionsToolbar"

export function QuestionsPage() {
    const model = useQuestionsPage()

    return (
        <Page>
            <PageHeader
                title="Câu hỏi"
                description="Ngân hàng câu hỏi mà mọi vòng đấu lấy ra."
                actions={
                    <Button size="sm" onClick={() => model.openNew()}>
                        <Plus className="size-4" aria-hidden /> Câu hỏi mới
                    </Button>
                }
            />

            {model.selected.size > 0 && <BulkActionBar model={model} />}

            {model.bulkFlash && (
                <p className="text-xs text-muted-foreground" role="status">
                    {model.bulkFlash}
                </p>
            )}

            <QuestionsToolbar
                state={model.state}
                searchInput={model.searchInput}
                counts={model.counts.data}
                rows={model.rows}
                selected={model.selected}
                onToggleAll={() => model.toggleAll(model.rows)}
                update={model.update}
                setSearchInput={model.setSearchInput}
                searchNow={model.searchNow}
            />

            <QuestionsBoard model={model} />

            <QuestionOverlays model={model} />
        </Page>
    )
}
