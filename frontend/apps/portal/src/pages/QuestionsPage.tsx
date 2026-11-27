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
                title="Questions"
                description="The question bank every round draws from."
                actions={
                    <Button size="sm" onClick={() => model.openNew()}>
                        <Plus className="size-4" aria-hidden /> New question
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
                update={model.update}
                setSearchInput={model.setSearchInput}
                searchNow={model.searchNow}
            />

            <QuestionsBoard model={model} />

            <QuestionOverlays model={model} />
        </Page>
    )
}
