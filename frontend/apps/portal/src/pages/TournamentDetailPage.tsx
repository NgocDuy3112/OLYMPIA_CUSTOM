import { useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@shared/ui/tabs"
import { errorMessage } from "@shared/lib/error-text"
import { ErrorPanel, ListSkeleton, Page, PageHeader } from "@/components/page"
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog"
import { useCloseTournament, useDeleteTournament, useMatches, useTournament } from "@/lib/tournament"
import { useMe } from "@/lib/session"
import { MatchesTab } from "@/components/matches-tab"
import { StagesTab } from "@/components/stages-tab"
import { TournamentConfigTab } from "@/components/tournament-config-tab"
import { StandingsTab } from "@/components/standings-tab"
import { GroupsTab } from "@/components/groups-tab"
import { ChevronRight, Lock, Trash2 } from "lucide-react"


export function TournamentDetailPage() {
    const { tournamentId = "" } = useParams()
    const navigate = useNavigate()
    const tournament = useTournament(tournamentId)
    const matches = useMatches(tournamentId)
    const me = useMe()
    const remove = useDeleteTournament(tournamentId)
    const close = useCloseTournament(tournamentId)
    const [confirming, setConfirming] = useState(false)
    const [closing, setClosing] = useState(false)

    if (tournament.isPending) {
        return (
            <Page>
                <ListSkeleton rows={3} />
            </Page>
        )
    }
    if (tournament.isError) {
        return (
            <Page>
                <ErrorPanel message={errorMessage(tournament.error)} />
            </Page>
        )
    }

    const s = tournament.data
    const assembled = matches.isPending || (matches.data?.items ?? []).some((match) => match.questions.length > 0)
    const frozen = s.closedAt !== null || assembled
    const isAdmin = me.data?.role === "ADMIN"
    const isOwner = me.data?.id === s.ownerId
    const canClose = (isAdmin || isOwner) && s.closedAt === null
    let closeTitle = "Đóng giải đấu"
    if (s.closedAt !== null) closeTitle = "Giải đấu đã đóng"
    else if (!canClose) closeTitle = "Chỉ chủ giải hoặc admin mới đóng được giải"
    let deleteTitle = "Chỉ admin mới xoá được giải đấu"
    if (isAdmin) deleteTitle = "Xoá giải đấu"
    let deleteError: string | null = null
    if (remove.isError) deleteError = remove.error.message
    let closeError: string | null = null
    if (close.isError) closeError = errorMessage(close.error)

    return (
        <Page>
            <nav aria-label="Đường dẫn" className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Link
                    className="rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                    to="/"
                >
                    Giải đấu
                </Link>
                <ChevronRight className="size-3.5" aria-hidden />
                <span className="text-foreground">{s.name}</span>
            </nav>
            <PageHeader
                title={s.name}
                description="Trận đấu, bảng xếp hạng, bảng đấu và các giai đoạn của giải này."
                actions={
                    <div className="flex flex-wrap items-center justify-end gap-2">
                        {s.current && <Badge>Hiện tại</Badge>}
                        {s.closedAt && <Badge variant="secondary">Đã đóng</Badge>}
                        {frozen && <Badge variant="outline">Luật đã chốt</Badge>}
                        <Button
                            size="sm"
                            variant="outline"
                            aria-label="Đóng giải đấu"
                            title={closeTitle}
                            disabled={!canClose || close.isPending}
                            onClick={() => setClosing(true)}
                        >
                            <Lock className="size-4" aria-hidden /> Đóng
                        </Button>
                        <Button
                            size="sm"
                            variant="destructive"
                            aria-label="Xoá giải đấu"
                            title={deleteTitle}
                            disabled={!isAdmin || remove.isPending}
                            onClick={() => setConfirming(true)}
                        >
                            <Trash2 className="size-4" aria-hidden /> Xoá
                        </Button>
                    </div>
                }
            />

            <Tabs defaultValue="matches">
                <TabsList variant="line" className="justify-start gap-6 overflow-x-auto border-b">
                    <TabsTrigger value="matches" className="flex-none">Trận đấu</TabsTrigger>
                    <TabsTrigger value="standings" className="flex-none">Bảng xếp hạng</TabsTrigger>
                    <TabsTrigger value="groups" className="flex-none">Bảng đấu</TabsTrigger>
                    <TabsTrigger value="stages" className="flex-none">Giai đoạn</TabsTrigger>
                    <TabsTrigger value="config" className="flex-none">Cấu hình</TabsTrigger>
                </TabsList>

                <TabsContent value="matches">
                    <MatchesTab
                        tournamentId={tournamentId}
                        tournament={s}
                        seats={s.format.competitorsPerMatch}
                    />
                </TabsContent>

                <TabsContent value="standings">
                    <StandingsTab tournamentId={tournamentId} />
                </TabsContent>

                <TabsContent value="groups">
                    <GroupsTab tournamentId={tournamentId} />
                </TabsContent>

                <TabsContent value="stages">
                    <StagesTab tournamentId={tournamentId} tournament={s} />
                </TabsContent>

                <TabsContent value="config">
                    <TournamentConfigTab tournamentId={tournamentId} tournament={s} />
                </TabsContent>

            </Tabs>

            {closing && (
                <Dialog open onOpenChange={(next) => { if (!next) setClosing(false) }}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle>Đóng giải đấu này?</DialogTitle>
                        </DialogHeader>
                        <div className="grid gap-3">
                            <p className="rounded-lg border px-3 py-2 text-sm text-foreground">{s.name}</p>
                            <p className="text-sm text-muted-foreground">
                                Giải thôi là giải hiện tại và từ chối mọi thay đổi. Trận đấu, bảng xếp hạng
                                và câu hỏi đã ghép vẫn được giữ lại.
                            </p>
                        </div>
                        {closeError && <p role="alert" className="text-sm text-destructive">{closeError}</p>}
                        <DialogFooter className="gap-2">
                            <Button variant="outline" onClick={() => setClosing(false)} disabled={close.isPending}>
                                Huỷ
                            </Button>
                            <Button
                                disabled={close.isPending}
                                onClick={() => close.mutate(undefined, { onSuccess: () => setClosing(false) })}
                            >
                                Đóng giải đấu
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}

            {confirming && (
                <ConfirmDeleteDialog
                    title="Xoá giải đấu này?"
                    subject={s.name}
                    description="Giải biến mất khỏi mọi danh sách. Trận đấu, bảng xếp hạng và câu hỏi đã ghép vẫn nằm trong cơ sở dữ liệu."
                    error={deleteError}
                    pending={remove.isPending}
                    onCancel={() => setConfirming(false)}
                    onConfirm={() => remove.mutate(undefined, { onSuccess: () => navigate("/") })}
                />
            )}
        </Page>
    )
}
