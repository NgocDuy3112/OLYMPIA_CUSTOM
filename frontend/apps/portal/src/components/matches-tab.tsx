import { useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { Pencil, Plus, Trash2, X } from "lucide-react"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@shared/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@shared/ui/table"
import { errorMessage } from "@shared/lib/error-text"
import { gameplayAudienceUrl } from "@shared/results/links"
import { STATUS_LABEL } from "@shared/results/schedule/status"
import { ErrorPanel, ListSkeleton } from "@/components/page"
import { allowedSeatsOf, seatsPhrase } from "@/lib/tournaments"
import { useMe } from "@/lib/session"
import {
    useDeleteMatch,
    useEjectSeat,
    useEnrolled,
    useMatches,
    useTransitionMatch,
    type MatchSummary,
    type TournamentDetail,
} from "@/lib/tournament"
import { AddSeatDialog } from "./add-seat-dialog"
import { EditMatchDialog } from "./edit-match-dialog"
import { ConfirmDeleteDialog } from "./confirm-delete-dialog"
import { NewMatchDialog } from "./new-match-dialog"


const short = (id: string) => id.slice(0, 8)


type MatchStatusOfSummary = MatchSummary["status"]

function deleteDialogTitle(status: MatchStatusOfSummary): string {
    if (status === "LIVE") return "Xoá trận đang diễn ra?"
    if (status === "FINISHED") return "Xoá trận đã kết thúc?"
    return "Xoá trận này?"
}

function deleteDialogBody(status: MatchStatusOfSummary): string {
    if (status === "LIVE") {
        return "Trận đang diễn ra — xoá là dừng ngay lập tức: mọi đáp án, điểm và trạng thái "
            + "của trận này bị xoá theo. Không hoàn tác được."
    }
    if (status === "FINISHED") {
        return "Trận đã kết thúc — xoá sẽ xoá cả đáp án, điểm và kết quả của trận. "
            + "Không hoàn tác được."
    }
    return "Trận biến mất khỏi giải, cùng toàn bộ câu hỏi đã ghép. Không hoàn tác được."
}

export function MatchesTab({
    tournamentId,
    tournament,
    seats,
}: {
    tournamentId: string
    tournament: TournamentDetail
    seats: number
}) {
    const matches = useMatches(tournamentId, { watchController: true })
    const enrolled = useEnrolled(tournamentId)
    const eject = useEjectSeat(tournamentId)
    const remove = useDeleteMatch(tournamentId)
    const me = useMe()
    const isAdmin = me.data?.role === "ADMIN"
    // Name and seats freeze at LIVE, and only the owner or an admin may move them.
    const canWrite = isAdmin || (me.data?.id !== undefined && tournament.ownerId === me.data.id)
    const allowedSeats = allowedSeatsOf(tournament.format)

    const [creating, setCreating] = useState(false)
    const [deleting, setDeleting] = useState<MatchSummary | null>(null)
    // A match can be made before the lineup is known, and the seats filled in here.
    const [seating, setSeating] = useState<MatchSummary | null>(null)
    const [editing, setEditing] = useState<MatchSummary | null>(null)
    // A cross-app link is a build-time address: when it was never configured the click used
    // to throw into the void. Say it out loud instead of a button that does nothing.
    const [linkError, setLinkError] = useState<string | null>(null)
    const transition = useTransitionMatch(tournamentId)

    const openStage = (match: { id: string; status: string }) => {
        // open synchronously inside the click — window.open after the async
        // transition would be blocked as a popup
        window.open(`/tournaments/${tournamentId}/matches/${match.id}/control`, "_blank")
        if (match.status === "UPCOMING") {
            transition.mutate({ matchId: match.id, status: "LIVE" })
        }
    }

    const openAudience = (match: { id: string }) => {
        try {
            window.open(gameplayAudienceUrl(tournamentId, match.id), "_blank")
            setLinkError(null)
        } catch (cause) {
            setLinkError(cause instanceof Error ? cause.message : errorMessage(cause))
        }
    }

    if (matches.isPending) return <ListSkeleton />
    if (matches.isError) return <ErrorPanel message={errorMessage(matches.error)} />

    const data = matches.data
    const names = new Map((enrolled.data?.items ?? []).map((row) => [row.userId, row.displayName]))
    const nameOf = (userId: string) => names.get(userId) ?? `Không rõ (${short(userId)})`

    let matchSummary = `${data.items.length} trận`
    if (data.items.length === 0) matchSummary = "Chưa có trận nào. Tạo trận đầu tiên."
    let deleteError: string | null = null
    if (remove.isError) deleteError = remove.error.message

    let matchesSlot: ReactNode = (
        <Table className="min-w-[44rem]">
            <TableHeader>
                <TableRow>
                    <TableHead className="pl-6">Trận</TableHead>
                    <TableHead>Thí sinh</TableHead>
                    <TableHead className="w-40 pr-6 text-right">Trạng thái</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {data.items.map((match) => {
                    const seated = match.players.flatMap((seat) => {
                        if (seat.userId) return [seat.userId]
                        return []
                    })
                    let questionCls = "text-xs text-muted-foreground"
                    if (match.status === "UPCOMING") questionCls = "text-xs text-amber-600 dark:text-amber-500"
                    if (match.questions.length > 0) questionCls = "text-xs text-muted-foreground"
                    let questionText = "chưa có câu hỏi"
                    if (match.status === "UPCOMING") questionText = "chưa có câu — nhấn để thêm"
                    if (match.questions.length > 0) questionText = `${match.questions.length} câu hỏi`
                    // One desk drives; the others watch. A live lease held by someone else
                    // greys the button out, and the list refetches so it lights up again when
                    // that desk stops beating.
                    const heldByOther = match.controllerActive && match.controllerId !== me.data?.id
                    let controlTitle = "Mở bàn điều khiển trận này"
                    if (heldByOther) {
                        controlTitle = `Đang được ${match.controllerName ?? "một người vận hành khác"} điều khiển`
                    }
                    let statusSlot: ReactNode = (
                        <div className="flex flex-col items-end gap-1">
                            <div className="flex items-center justify-end gap-1">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    aria-label={`Điều khiển ${match.label}`}
                                    title={controlTitle}
                                    onClick={() => openStage(match)}
                                    disabled={heldByOther || transition.isPending}
                                >
                                    Điều khiển
                                </Button>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Theo dõi ${match.label}`}
                                    title="Mở màn hình khán giả — xem như LED, không bấm được gì"
                                    onClick={() => openAudience(match)}
                                >
                                    Theo dõi
                                </Button>
                            </div>
                            {heldByOther && (
                                <span className="text-xs text-muted-foreground">
                                    {match.controllerName ?? "Người khác"} đang điều khiển
                                </span>
                            )}
                        </div>
                    )
                    if (match.status === "FINISHED") {
                        statusSlot = (
                            <div className="flex items-center justify-end gap-1">
                                <Badge variant="secondary">Đã kết thúc</Badge>
                                <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Theo dõi ${match.label}`}
                                    title="Mở màn hình khán giả — xem lại như LED, không bấm được gì"
                                    onClick={() => openAudience(match)}
                                >
                                    Theo dõi
                                </Button>
                            </div>
                        )
                    }
                    // A match can be erased in any state: a broken one on air is exactly the
                    // one that has to go, and the dialog makes the cost plain before it does.
                    let deleteTitle = "Xoá trận"
                    if (match.status === "LIVE") deleteTitle = "Xoá trận đang diễn ra"
                    if (match.status === "FINISHED") deleteTitle = "Xoá trận đã kết thúc"
                    return (
                        <TableRow key={match.id}>
                            <TableCell className="pl-6">
                                <div className="flex items-center gap-2">
                                    <Link
                                        to={`/tournaments/${tournamentId}/matches/${match.id}`}
                                        className="font-medium hover:underline"
                                        title="Mở trận — xem và thêm câu hỏi"
                                    >
                                        {match.label}
                                    </Link>
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    {match.stageId}
                                </div>
                                
                                <div className={questionCls}>
                                    {questionText}
                                </div>
                            </TableCell>
                            <TableCell>
                                <div className="flex flex-wrap gap-1">
                                    {match.status === "UPCOMING" && canWrite && (
                                        <button
                                            type="button"
                                            onClick={() => setEditing(match)}
                                            aria-label={`Chỉnh sửa trận ${match.label}`}
                                            title="Chỉnh sửa trận — tên và đội hình"
                                            className="flex items-center gap-0.5 rounded border border-dashed border-border px-1.5 py-0.5 text-xs text-muted-foreground hover:border-solid hover:text-foreground"
                                        >
                                            <Pencil className="size-3" aria-hidden /> Sửa
                                        </button>
                                    )}
                                    {match.status === "UPCOMING"
                                        && seated.length < Math.max(...allowedSeats)
                                        && canWrite && (
                                        <button
                                            type="button"
                                            onClick={() => setSeating(match)}
                                            aria-label={`Thêm thí sinh vào ${match.label}`}
                                            title="Thêm thí sinh vào trận"
                                            className="flex items-center gap-0.5 rounded border border-dashed border-border px-1.5 py-0.5 text-xs text-muted-foreground hover:border-solid hover:text-foreground"
                                        >
                                            <Plus className="size-3" aria-hidden /> Ghế
                                        </button>
                                    )}
                                    {seated.map((userId) => (
                                        <span
                                            key={userId}
                                            className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs"
                                        >
                                            {nameOf(userId)}
                                            <button
                                                type="button"
                                                aria-label={`Gỡ ${nameOf(userId)} khỏi trận`}
                                                title="Gỡ khỏi trận — thí sinh vào nhầm mã"
                                                disabled={eject.isPending}
                                                onClick={() =>
                                                    eject.mutate({ matchId: match.id, userId })
                                                }
                                                className="text-muted-foreground hover:text-destructive"
                                            >
                                                <X className="size-3" aria-hidden />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            </TableCell>
                            <TableCell className="pr-6 text-right">
                                <div className="flex items-center justify-end gap-1">
                                    {statusSlot}
                                    {isAdmin && (
                                        <Button
                                            size="icon-sm"
                                            variant="ghost"
                                            aria-label={`Xoá trận ${match.label}`}
                                            title={deleteTitle}
                                            disabled={remove.isPending}
                                            onClick={() => setDeleting(match)}
                                        >
                                            <Trash2 className="size-3.5" aria-hidden />
                                        </Button>
                                    )}
                                </div>
                            </TableCell>
                        </TableRow>
                    )
                })}
            </TableBody>
        </Table>
    )
    if (data.items.length === 0) {
        matchesSlot = (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
                Mỗi trận có {seatsPhrase(allowedSeats)} thí sinh.
            </p>
        )
    }

    return (
        <div className="flex flex-col gap-4">
            <Card>
                <CardHeader>
                    <CardTitle className="text-base">Trận đấu</CardTitle>
                    <CardDescription>
                        {matchSummary}
                    </CardDescription>
                    <CardAction>
                        <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
                            Trận mới
                        </Button>
                    </CardAction>
                </CardHeader>

                <CardContent className="p-0">
                    {eject.isError && (
                        <p role="alert" className="px-6 pb-4 text-sm text-destructive">{eject.error.message}</p>
                    )}

                    {linkError !== null && (
                        <p role="alert" className="px-6 pb-4 text-sm text-destructive">
                            Không mở được màn hình khán giả: {linkError}
                        </p>
                    )}

                    {matchesSlot}
                </CardContent>
            </Card>

            {creating && (
                <NewMatchDialog
                    tournamentId={tournamentId}
                    tournament={tournament}
                    seats={seats}
                    allowedSeats={allowedSeats}
                    open
                    onOpenChange={(open) => { if (!open) setCreating(false) }}
                />
            )}

            {editing && (
                <EditMatchDialog
                    tournamentId={tournamentId}
                    match={editing}
                    enrolled={enrolled.data?.items ?? []}
                    maxSeats={Math.max(...allowedSeats)}
                    onClose={() => setEditing(null)}
                />
            )}

            {seating && (
                <AddSeatDialog
                    tournamentId={tournamentId}
                    match={seating}
                    enrolled={enrolled.data?.items ?? []}
                    maxSeats={Math.max(...allowedSeats)}
                    onClose={() => setSeating(null)}
                />
            )}

            {deleting && (
                <ConfirmDeleteDialog
                    title={deleteDialogTitle(deleting.status)}
                    subject={`${deleting.label} — ${STATUS_LABEL[deleting.status]}`}
                    description={deleteDialogBody(deleting.status)}
                    error={deleteError}
                    pending={remove.isPending}
                    onCancel={() => setDeleting(null)}
                    onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
                />
            )}
        </div>
    )
}
