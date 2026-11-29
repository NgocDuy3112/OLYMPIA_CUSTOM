import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@shared/ui/card"
import { errorMessage } from "@shared/lib/error-text"
import { ErrorPanel, ListSkeleton } from "@/components/page"
import { EditPlayerDialog } from "./players-desk/edit-player-dialog"
import { EnrollDialog } from "./players-desk/enroll-dialog"
import { LeaveDialog } from "./players-desk/leave-dialog"
import { usePlayersDesk } from "./players-desk/model"
import { PlayersTable } from "./players-desk/players-table"

export function PlayersDesk() {
    const desk = usePlayersDesk()

    if (desk.players.isPending) return <ListSkeleton />
    if (desk.players.isError) return <ErrorPanel message={errorMessage(desk.players.error)} />

    const { dialog, rows } = desk

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Thí sinh</CardTitle>
                <CardDescription>{desk.hint}</CardDescription>
                <CardAction>
                    <span className="text-xs text-muted-foreground">
                        Ghi danh từng người vào giải ở cột Thao tác
                    </span>
                </CardAction>
            </CardHeader>

            <CardContent className="p-0">
                {desk.deskError && (
                    <p role="alert" className="px-6 pb-4 text-sm text-destructive">{desk.deskError}</p>
                )}

                {rows.length === 0 && (
                    <p className="px-6 pb-6 text-sm text-muted-foreground">
                        Thí sinh vào danh sách này ngay khi họ đăng nhập Google — không cần tạo tài khoản ở đây.
                    </p>
                )}
                {rows.length > 0 && (
                    <PlayersTable
                        rows={rows}
                        tournamentsPending={desk.tournamentsPending}
                        openFor={desk.openFor}
                        onEdit={desk.startEdit}
                        onEnroll={desk.openEnroll}
                        onLeave={desk.openLeave}
                    />
                )}
            </CardContent>

            {dialog?.kind === "edit" && (
                <EditPlayerDialog
                    editName={dialog.name}
                    editEmail={dialog.email}
                    editDiscord={dialog.discord}
                    saveLabel={desk.saveLabel}
                    updatePending={desk.updatePending}
                    updateError={desk.updateError}
                    onNameChange={desk.setEditName}
                    onEmailChange={desk.setEditEmail}
                    onDiscordChange={desk.setEditDiscord}
                    onClose={desk.closeDialogs}
                    onSubmit={desk.save}
                />
            )}

            {dialog?.kind === "enroll" && (
                <EnrollDialog
                    player={dialog.player}
                    options={desk.openFor(dialog.player)}
                    enrollTournament={dialog.tournamentId}
                    enrollLabel={desk.enrollLabel}
                    enrollPending={desk.enrollPending}
                    enrollError={desk.enrollError}
                    tournamentsPending={desk.tournamentsPending}
                    onTournamentChange={desk.setEnrollTournament}
                    onClose={desk.closeDialogs}
                    onSubmit={desk.submitEnroll}
                />
            )}

            {dialog?.kind === "leave" && (
                <LeaveDialog
                    player={dialog.player}
                    leaveTournament={dialog.tournamentId}
                    leaveLabel={desk.leaveLabel}
                    leavePending={desk.leavePending}
                    leaveError={desk.leaveError}
                    onTournamentChange={desk.setLeaveTournament}
                    onClose={desk.closeDialogs}
                    onSubmit={desk.submitLeave}
                />
            )}
        </Card>
    )
}
