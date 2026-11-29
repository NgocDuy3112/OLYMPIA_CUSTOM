import { Copy, Globe, ListPlus, X } from "lucide-react"
import { Button } from "@shared/ui/button"
import { bucketOf, groupLabelOf, TABS } from "../model"
import type { QuestionsPageModel } from "../model/use-questions-page"

const SELECT_CLASS =
    "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

function bucketsText(model: QuestionsPageModel): string {
    const labels = [...model.selected.values()].map((row) => groupLabelOf(bucketOf(row)) ?? "chưa gán")
    return [...new Set(labels)].join(", ")
}

export function BulkActionBar({ model }: { model: QuestionsPageModel }) {
    return (
        <div className="sticky top-0 z-40 border-b bg-card/95 py-3 shadow-md backdrop-blur">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">{model.selected.size} đã chọn</span>
                <span className="text-xs text-muted-foreground">ở {bucketsText(model)}</span>
                <Button
                    className="ml-auto"
                    size="sm"
                    variant="outline"
                    aria-label="Đăng các câu đã chọn"
                    title="Đăng các câu đã chọn"
                    disabled={model.bulkBusy || !model.isAdmin}
                    onClick={() => model.bulkStatus("PUBLISHED")}
                >
                    <Globe className="size-4" aria-hidden />
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    aria-label="Nhân bản"
                    title="Nhân bản"
                    disabled={model.bulkBusy}
                    onClick={model.bulkDuplicate}
                >
                    <Copy className="size-4" aria-hidden />
                </Button>
                <select
                    value=""
                    disabled={model.bulkBusy}
                    aria-label="Gắn nhóm cho các câu đã chọn"
                    onChange={(event) => {
                        if (event.target.value) model.bulkBucket(event.target.value)
                    }}
                    className={SELECT_CLASS}
                >
                    <option value="">Gắn nhóm…</option>
                    {TABS.flatMap((tabDef) =>
                        tabDef.groups.map((group) => (
                            <option key={group.bucket ?? group.label} value={group.bucket ?? ""}>
                                {tabDef.label} · {group.label}
                            </option>
                        ))
                    )}
                </select>
                <Button
                    size="sm"
                    variant="outline"
                    aria-label="Thêm vào trận"
                    title="Thêm vào trận"
                    disabled={model.bulkBusy}
                    onClick={() => model.setAddRows([...model.selected.values()])}
                >
                    <ListPlus className="size-4" aria-hidden />
                </Button>
                <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Bỏ chọn"
                    title="Bỏ chọn"
                    disabled={model.bulkBusy}
                    onClick={model.clearSelection}
                >
                    <X className="size-4" aria-hidden />
                </Button>
                {model.bulkBusy && <span className="text-xs text-muted-foreground">Đang xử lý…</span>}
            </div>
        </div>
    )
}
