import { Search } from "lucide-react"
import { cn } from "cn"
import { Button } from "@shared/ui/button"
import { Input } from "@shared/ui/input"
import { TABS, type BankQuestion, type Status, type UrlState } from "../model"
import { SelectAllRowsBox } from "./SelectBox"

const SELECT_CLASS =
    "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

export function QuestionsToolbar({
    state,
    searchInput,
    counts,
    rows,
    selected,
    onToggleAll,
    update,
    setSearchInput,
    searchNow,
}: {
    state: UrlState
    searchInput: string
    counts?: Record<string, number>
    rows: BankQuestion[]
    selected: Map<string, BankQuestion>
    onToggleAll: () => void
    update: (patch: Partial<UrlState>) => void
    setSearchInput: (value: string) => void
    searchNow: () => void
}) {
    return (
        <div className="flex flex-wrap items-end gap-3">
            <label className="flex h-8 items-center gap-2 text-sm">
                <SelectAllRowsBox rows={rows} selected={selected} onToggleAll={onToggleAll} />
                Chọn tất cả
                {selected.size > 0 && (
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                        {selected.size}
                    </span>
                )}
            </label>

            <label className="grid gap-1 text-sm">
                Trạng thái
                <select
                    value={state.status}
                    onChange={(event) => update({ status: event.target.value as Status | "ALL" })}
                    className={SELECT_CLASS}
                >
                    <option value="ALL">Tất cả</option>
                    <option value="DRAFT">Bản nháp</option>
                    <option value="PUBLISHED">Đã đăng</option>
                </select>
            </label>

            <form
                className="flex items-end gap-2"
                onSubmit={(event) => {
                    event.preventDefault()
                    searchNow()
                }}
            >
                <label className="grid gap-1 text-sm">
                    Tìm kiếm
                    <Input
                        value={searchInput}
                        onChange={(event) => setSearchInput(event.target.value)}
                        placeholder="nội dung câu hỏi…"
                        aria-label="Tìm theo nội dung câu hỏi"
                        className="w-64"
                    />
                </label>
                <Button type="submit" variant="outline" aria-label="Tìm" title="Tìm">
                    <Search className="size-4" aria-hidden />
                </Button>
            </form>

            {TABS.map((tab) => {
                const active = state.tab === tab.id
                const count = tab.groups.reduce(
                    (sum, group) => sum + (counts?.[group.bucket ?? ""] ?? 0),
                    0
                )
                let tabCls = "bg-background hover:bg-muted"
                if (active) tabCls = "border-primary bg-primary text-primary-foreground"
                return (
                    <button
                        key={tab.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => update({ tab: tab.id })}
                        className={cn(
                            "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                            tabCls
                        )}
                    >
                        {tab.label}
                        <span className="ml-1.5 text-xs font-normal opacity-70">{count}</span>
                    </button>
                )
            })}
        </div>
    )
}
