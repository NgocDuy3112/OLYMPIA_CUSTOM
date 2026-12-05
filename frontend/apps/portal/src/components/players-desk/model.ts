import { useState, type FormEvent } from "react"
import {
    useDeletePlayer,
    useEnrollIntoTournament,
    usePlayers,
    useRemoveFromTournament,
    useUpdatePlayer,
    type PlayerRow,
} from "@/lib/players"
import { useTournaments, type Tournament } from "@/lib/tournaments"
import { DISCORD_SHAPE, discordValue } from "@/lib/discord"

/**
 * The open dialog names a player by id, never by value: a roster edit behind the dialog (a
 * tournament chip removed, the account erased) has to reach what the dialog shows.
 */
export type DeskDialog =
    | { kind: "edit"; userId: string; name: string; email: string; discord: string }
    | { kind: "enroll"; userId: string; tournamentId: string }
    | { kind: "leave"; userId: string }

export function usePlayersDesk() {
    const players = usePlayers()
    const tournaments = useTournaments({ limit: 100 })
    const update = useUpdatePlayer()
    const enroll = useEnrollIntoTournament()
    const leave = useRemoveFromTournament()
    const erase = useDeletePlayer()

    // Three mutually exclusive dialogs with their own fields live in one slot, so
    // opening one cannot leave another one's fields behind.
    const [dialog, setDialog] = useState<DeskDialog | null>(null)

    const allTournaments: Tournament[] = tournaments.data?.items ?? []

    const rows = players.data?.items ?? []
    const enrolledSomewhere = rows.filter((row) => row.enrollments.length > 0).length
    // The dialog reads the roster, not the row it was opened with: a chip that was just
    // removed, or an account that was just erased, has to be gone from the dialog too.
    const dialogPlayer = dialog === null ? null : rows.find((row) => row.userId === dialog.userId) ?? null

    const openFor = (row: PlayerRow) =>
        allTournaments.filter(
            (tournament) => !row.enrollments.some((entry) => entry.tournamentId === tournament.id)
        )

    const closeDialogs = () => {
        setDialog(null)
        enroll.reset()
        leave.reset()
        erase.reset()
    }

    const startEdit = (row: PlayerRow) => {
        closeDialogs()
        setDialog({
            kind: "edit",
            userId: row.userId,
            name: row.displayName,
            email: row.email ?? "",
            discord: row.discordId ?? "",
        })
        update.reset()
    }

    const openEnroll = (row: PlayerRow) => {
        const options = openFor(row)
        setDialog({ kind: "enroll", userId: row.userId, tournamentId: options[0]?.id ?? "" })
        leave.reset()
        enroll.reset()
        erase.reset()
    }

    const openLeave = (row: PlayerRow) => {
        setDialog({ kind: "leave", userId: row.userId })
        enroll.reset()
        leave.reset()
        erase.reset()
    }

    const setEditName = (value: string) =>
        setDialog((current) => (current?.kind === "edit" ? { ...current, name: value } : current))
    const setEditEmail = (value: string) =>
        setDialog((current) => (current?.kind === "edit" ? { ...current, email: value } : current))
    const setEditDiscord = (value: string) =>
        setDialog((current) => (current?.kind === "edit" ? { ...current, discord: value } : current))

    const setEnrollTournament = (value: string) =>
        setDialog((current) => (current?.kind === "enroll" ? { ...current, tournamentId: value } : current))

    const save = (event: FormEvent) => {
        event.preventDefault()
        if (dialog?.kind !== "edit" || update.isPending || dialogPlayer === null) return
        const trimmed = dialog.name.trim()
        if (!trimmed) return
        const address = dialog.email.trim()
        const discord = discordValue(dialog.discord)
        if (discord !== "" && !DISCORD_SHAPE.test(discord)) return
        const discordChanged = (dialogPlayer.discordId ?? "") !== discord
        let email: string | null = address
        if (address === "") email = null
        let discordId: string | null = discord
        if (discord === "") discordId = null
        const input: { userId: string; displayName: string; email: string | null; discordId?: string | null } = {
            userId: dialog.userId,
            displayName: trimmed,
            email,
        }
        if (discordChanged) input.discordId = discordId
        update.mutate(input, { onSuccess: () => setDialog(null) })
    }

    const submitEnroll = (event: FormEvent) => {
        event.preventDefault()
        if (dialog?.kind !== "enroll" || !dialog.tournamentId || enroll.isPending) return
        enroll.mutate(
            { tournamentId: dialog.tournamentId, userIds: [dialog.userId] },
            { onSuccess: closeDialogs }
        )
    }

    const removeFromTournament = (tournamentId: string) => {
        if (dialog?.kind !== "leave" || leave.isPending) return
        leave.mutate({ tournamentId, userId: dialog.userId })
    }

    const submitErase = (event: FormEvent) => {
        event.preventDefault()
        if (dialog?.kind !== "leave" || erase.isPending) return
        erase.mutate(dialog.userId, { onSuccess: closeDialogs })
    }

    let hint = `${rows.length} tài khoản · ${enrolledSomewhere} ghi danh ít nhất một giải — thí sinh tự xuất hiện ở đây khi đăng nhập Google.`
    if (rows.length === 0) hint = "Chưa có tài khoản nào."

    let deskError: string | null = null
    if (update.isError && dialog?.kind !== "edit") deskError = update.error.message

    let saveLabel = "Lưu"
    if (update.isPending) saveLabel = "Đang lưu…"
    let enrollLabel = "Ghi danh"
    if (enroll.isPending) enrollLabel = "Đang ghi danh…"
    const leaveLabel = leave.isPending ? "Đang bỏ…" : ""
    let eraseLabel = "Bỏ"
    if (erase.isPending) eraseLabel = "Đang xoá…"

    return {
        players,
        tournamentsPending: tournaments.isPending,
        rows,
        hint,
        deskError,
        dialog,
        dialogPlayer,
        openFor,
        startEdit,
        openEnroll,
        openLeave,
        closeDialogs,
        save,
        submitEnroll,
        removeFromTournament,
        submitErase,
        setEditName,
        setEditEmail,
        setEditDiscord,
        setEnrollTournament,
        saveLabel,
        enrollLabel,
        leaveLabel,
        eraseLabel,
        updatePending: update.isPending,
        updateError: update.isError ? update.error.message : null,
        enrollPending: enroll.isPending,
        enrollError: enroll.isError ? enroll.error.message : null,
        leavePending: leave.isPending,
        leaveError: leave.isError ? leave.error.message : null,
        erasePending: erase.isPending,
        eraseError: erase.isError ? erase.error.message : null,
    }
}

export type PlayersDeskModel = ReturnType<typeof usePlayersDesk>
