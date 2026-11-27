import { useState, type FormEvent } from "react"
import {
    useEnrollIntoTournament,
    usePlayers,
    useRemoveFromTournament,
    useUpdatePlayer,
    type PlayerRow,
} from "@/lib/players"
import { useTournaments, type Tournament } from "@/lib/tournaments"
import { DISCORD_SHAPE, discordValue } from "@/lib/discord"

export type DeskDialog =
    | { kind: "edit"; player: PlayerRow; name: string; email: string; discord: string }
    | { kind: "enroll"; player: PlayerRow; tournamentId: string }
    | { kind: "leave"; player: PlayerRow; tournamentId: string }

export function usePlayersDesk() {
    const players = usePlayers()
    const tournaments = useTournaments({ limit: 100 })
    const update = useUpdatePlayer()
    const enroll = useEnrollIntoTournament()
    const leave = useRemoveFromTournament()

    // Three mutually exclusive dialogs with their own fields live in one slot, so
    // opening one cannot leave another one's fields behind.
    const [dialog, setDialog] = useState<DeskDialog | null>(null)

    const allTournaments: Tournament[] = tournaments.data?.items ?? []

    const openFor = (row: PlayerRow) =>
        allTournaments.filter(
            (tournament) => !row.enrollments.some((entry) => entry.tournamentId === tournament.id)
        )

    const closeDialogs = () => {
        setDialog((current) => (current?.kind === "edit" ? current : null))
        enroll.reset()
        leave.reset()
    }

    const startEdit = (row: PlayerRow) => {
        closeDialogs()
        setDialog({
            kind: "edit",
            player: row,
            name: row.displayName,
            email: row.email ?? "",
            discord: row.discordId ?? "",
        })
        update.reset()
    }

    const openEnroll = (row: PlayerRow) => {
        const options = openFor(row)
        setDialog({ kind: "enroll", player: row, tournamentId: options[0]?.id ?? "" })
        leave.reset()
        enroll.reset()
    }

    const openLeave = (row: PlayerRow) => {
        setDialog({
            kind: "leave",
            player: row,
            tournamentId: row.enrollments[0]?.tournamentId ?? "",
        })
        enroll.reset()
        leave.reset()
    }

    const setEditName = (value: string) =>
        setDialog((current) => (current?.kind === "edit" ? { ...current, name: value } : current))
    const setEditEmail = (value: string) =>
        setDialog((current) => (current?.kind === "edit" ? { ...current, email: value } : current))
    const setEditDiscord = (value: string) =>
        setDialog((current) => (current?.kind === "edit" ? { ...current, discord: value } : current))

    const setEnrollTournament = (value: string) =>
        setDialog((current) => (current?.kind === "enroll" ? { ...current, tournamentId: value } : current))
    const setLeaveTournament = (value: string) =>
        setDialog((current) => (current?.kind === "leave" ? { ...current, tournamentId: value } : current))

    const save = (event: FormEvent) => {
        event.preventDefault()
        if (dialog?.kind !== "edit" || update.isPending) return
        const trimmed = dialog.name.trim()
        if (!trimmed) return
        const address = dialog.email.trim()
        const discord = discordValue(dialog.discord)
        if (discord !== "" && !DISCORD_SHAPE.test(discord)) return
        const discordChanged = (dialog.player.discordId ?? "") !== discord
        let email: string | null = address
        if (address === "") email = null
        let discordId: string | null = discord
        if (discord === "") discordId = null
        const input: { userId: string; displayName: string; email: string | null; discordId?: string | null } = {
            userId: dialog.player.userId,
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
            { tournamentId: dialog.tournamentId, userIds: [dialog.player.userId] },
            { onSuccess: closeDialogs }
        )
    }

    const submitLeave = (event: FormEvent) => {
        event.preventDefault()
        if (dialog?.kind !== "leave" || !dialog.tournamentId || leave.isPending) return
        leave.mutate(
            { tournamentId: dialog.tournamentId, userId: dialog.player.userId },
            { onSuccess: closeDialogs }
        )
    }

    const rows = players.data?.items ?? []
    const enrolledSomewhere = rows.filter((row) => row.enrollments.length > 0).length

    let hint = `${rows.length} tài khoản · ${enrolledSomewhere} ghi danh ít nhất một giải — thí sinh tự xuất hiện ở đây khi đăng nhập Google.`
    if (rows.length === 0) hint = "Chưa có tài khoản nào."

    let deskError: string | null = null
    if (update.isError && dialog?.kind !== "edit") deskError = update.error.message

    let saveLabel = "Lưu"
    if (update.isPending) saveLabel = "Saving…"
    let enrollLabel = "Ghi danh"
    if (enroll.isPending) enrollLabel = "Đang ghi danh…"
    let leaveLabel = "Bỏ"
    if (leave.isPending) leaveLabel = "Đang bỏ…"

    return {
        players,
        tournamentsPending: tournaments.isPending,
        rows,
        hint,
        deskError,
        dialog,
        openFor,
        startEdit,
        openEnroll,
        openLeave,
        closeDialogs,
        save,
        submitEnroll,
        submitLeave,
        setEditName,
        setEditEmail,
        setEditDiscord,
        setEnrollTournament,
        setLeaveTournament,
        saveLabel,
        enrollLabel,
        leaveLabel,
        updatePending: update.isPending,
        updateError: update.isError ? update.error.message : null,
        enrollPending: enroll.isPending,
        enrollError: enroll.isError ? enroll.error.message : null,
        leavePending: leave.isPending,
        leaveError: leave.isError ? leave.error.message : null,
    }
}

export type PlayersDeskModel = ReturnType<typeof usePlayersDesk>
