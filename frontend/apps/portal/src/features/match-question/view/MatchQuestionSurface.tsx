import { Badge } from "@shared/ui/badge"
import { ComposeDndProvider } from "@/components/compose-group"
import { MatchDirectImportDialog } from "@/components/match-direct-import-dialog"
import type { MatchSummary } from "@/lib/tournament"
import { useMatchQuestionSurface } from "../model/use-match-question-surface"
import { useQuestionUsage } from "../model/use-question-usage"
import { playedSourceIds } from "../model/usage"
import { BankPickerPane } from "./bank-picker-pane"
import { GroupPanes } from "./group-panes"
import { HeaderActions } from "./header-actions"
import { MatchTabsBar } from "./tabs-bar"
import { StatusBanners } from "./status-banners"

const PLAYED_HINT =
    "Câu đã được mở trên sàn khấu. Trận cũ chỉ tính được câu đã có người trả lời hoặc đã pick/bấm chuông — " +
    "những câu mở mà không ai trả lời thì không còn dấu vết."

export function MatchQuestionSurface({
    tournamentId,
    match,
}: {
    tournamentId: string
    match: MatchSummary
}) {
    const surface = useMatchQuestionSurface({ tournamentId, match })
    const { compose, notices, picker } = surface
    const usage = useQuestionUsage(tournamentId, match.id, match.status !== "UPCOMING")
    const played = playedSourceIds(usage.data?.items)
    const playedCount = match.questions.filter((question) => played.has(question.sourceId)).length

    return (
        <ComposeDndProvider onAdd={surface.handleAdd} onReorder={compose.handleReorder}>
            <section aria-label="Câu hỏi của trận" className="grid gap-4 rounded-xl border bg-card p-4 shadow-xs">
                <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <h2 className="font-heading text-sm font-semibold">Câu hỏi của trận</h2>
                    <Badge variant="outline">{match.questions.length} câu · đóng băng</Badge>
                    {match.status !== "UPCOMING" && (
                        <span title={PLAYED_HINT}>
                            <Badge variant={playedCount > 0 ? "default" : "secondary"}>
                                đã chơi {playedCount}/{match.questions.length}
                            </Badge>
                        </span>
                    )}
                    {surface.lastEvent && (
                        <span className="text-xs text-muted-foreground">
                            sửa gần nhất: rev {surface.lastEvent.revision} · +{surface.lastEvent.addedCount} −
                            {surface.lastEvent.removedCount}
                        </span>
                    )}
                    <HeaderActions
                        matchStatus={match.status}
                        editable={compose.editable}
                        statusText={compose.statusText}
                        savePending={compose.save.isPending}
                        onEnterCompose={compose.enterCompose}
                        onLeaveCompose={compose.leaveCompose}
                        onOpenImport={() => notices.patch({ importOpen: true })}
                    />
                </header>

                <StatusBanners
                    conflict={notices.conflict}
                    saveError={compose.saveError}
                    flash={notices.flash}
                    notice={notices.notice}
                    onSave={() => compose.save.mutate()}
                />

                {notices.importOpen && match.status === "UPCOMING" ? (
                    <MatchDirectImportDialog
                        open
                        onClose={() => notices.patch({ importOpen: false })}
                        tournamentId={tournamentId}
                        matchId={match.id}
                        onDone={(created, revision) => {
                            notices.patch({ notice: `Đã nhập ${created} câu vào trận · rev ${revision}.` })
                        }}
                    />
                ) : null}

                <MatchTabsBar tabId={surface.tabId} shown={compose.shown} onSelect={surface.setTabId} />

                <div className={surface.boardCls}>
                    <GroupPanes
                        tab={surface.tab}
                        shown={compose.shown}
                        unplaced={compose.unplaced}
                        editable={compose.editable}
                        rules={surface.rules}
                        playerCount={match.players.length}
                        played={played}
                        onRemove={compose.handleRemove}
                    />
                    {compose.editable && (
                        <BankPickerPane
                            tab={surface.tab}
                            search={picker.search}
                            onSearchChange={picker.setSearch}
                            pickerRows={picker.pickerRows}
                            total={picker.eligible.data?.total}
                            isPending={picker.eligible.isPending}
                            isError={picker.eligible.isError}
                            error={picker.eligible.isError ? picker.eligible.error : null}
                            shown={compose.shown}
                            onAdd={surface.handleAdd}
                        />
                    )}
                </div>
            </section>
        </ComposeDndProvider>
    )
}
