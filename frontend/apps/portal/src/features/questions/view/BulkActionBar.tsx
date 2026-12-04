import { Copy, Globe, ListPlus, X } from "lucide-react"
import { Button } from "@shared/ui/button"
import type { QuestionsPageModel } from "../model/use-questions-page"

export function BulkActionBar({ model }: { model: QuestionsPageModel }) {
    return (
        <div className="sticky top-0 z-40 border-b bg-card/95 py-3 shadow-md backdrop-blur">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold tabular-nums">{model.selected.size} câu đã chọn</span>
                <Button
                    className="ml-auto"
                    size="sm"
                    variant="outline"
                    aria-label="Đăng các câu đã chọn"
                    title="Đăng các câu đã chọn"
                    disabled={model.bulkBusy || !model.isAdmin}
                    onClick={() => model.bulkStatus("PUBLISHED")}
                >
                    <Globe className="size-4" aria-hidden /> Đăng
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    aria-label="Nhân bản"
                    title="Nhân bản"
                    disabled={model.bulkBusy}
                    onClick={model.bulkDuplicate}
                >
                    <Copy className="size-4" aria-hidden /> Nhân bản
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    aria-label="Thêm vào trận"
                    title="Thêm vào trận"
                    disabled={model.bulkBusy}
                    onClick={() => model.setAddRows([...model.selected.values()])}
                >
                    <ListPlus className="size-4" aria-hidden /> Thêm vào trận
                </Button>
                <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Bỏ chọn"
                    title="Bỏ chọn"
                    disabled={model.bulkBusy}
                    onClick={model.clearSelection}
                >
                    <X className="size-4" aria-hidden /> Bỏ chọn
                </Button>
                {model.bulkBusy && <span className="text-xs text-muted-foreground">Đang xử lý…</span>}
            </div>
        </div>
    )
}
