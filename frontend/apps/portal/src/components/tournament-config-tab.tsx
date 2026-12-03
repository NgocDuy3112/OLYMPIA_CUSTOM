import { useState, type FormEvent } from "react"
import { useUpdateTournament, type TournamentDetail } from "@/lib/tournament"
import { Button } from "@shared/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@shared/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@shared/ui/field"
import { Input } from "@shared/ui/input"

const SNOWFLAKE = /^[0-9]{15,30}$/

/**
 * Discord guild for this tournament: the server the bot mutes/deafens the contestants in.
 * Empty = fall back to the env default (DISCORD_GUILD_ID). Keyed by `updatedAt` like
 * MatchConfigForm — a saved (or refetched) tournament remounts the form with fresh state.
 */
export function TournamentConfigTab({ tournamentId, tournament }: {
    tournamentId: string
    tournament: TournamentDetail
}) {
    return (
        <ConfigForm
            key={tournament.updatedAt}
            tournamentId={tournamentId}
            tournament={tournament}
        />
    )
}

function ConfigForm({ tournamentId, tournament }: {
    tournamentId: string
    tournament: TournamentDetail
}) {
    const update = useUpdateTournament(tournamentId)
    const [guild, setGuild] = useState(tournament.discordGuildId ?? "")
    const [error, setError] = useState<string | null>(null)

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (update.isPending) return

        const value = guild.trim()
        if (value.length > 0 && !SNOWFLAKE.test(value)) {
            setError("ID Discord phải là 15-30 chữ số.")
            return
        }
        setError(null)
        update.mutate({ discordGuildId: value.length > 0 ? value : null })
    }

    let saved: string | null = null
    if (update.isSuccess) saved = "Đã lưu cấu hình Discord."

    return (
        <Card>
            <CardHeader>
                <CardTitle>Discord</CardTitle>
                <CardDescription>
                    Server Discord mà bot mute/deafen thí sinh cho các trận của giải này.
                    Mỗi giải có thể trỏ tới một server riêng; để trống thì dùng
                    DISCORD_GUILD_ID của máy chủ.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form onSubmit={submit} aria-busy={update.isPending}>
                    <FieldGroup>
                        <Field>
                            <FieldLabel htmlFor="tournament-discord-guild">
                                ID server Discord (Guild ID)
                            </FieldLabel>
                            <Input
                                id="tournament-discord-guild"
                                inputMode="numeric"
                                placeholder="123456789012345678"
                                value={guild}
                                onChange={(event) => setGuild(event.target.value)}
                            />
                            <FieldDescription>
                                Dev Mode → chuột phải server → Copy Server ID. Bot phải đã
                                được mời vào server này và có quyền mute/deafen.
                            </FieldDescription>
                        </Field>

                        {error && <FieldError>{error}</FieldError>}
                        {update.isError && !error && (
                            <FieldError>{update.error.message}</FieldError>
                        )}
                        {saved && (
                            <p role="status" className="font-sans text-sm text-muted-foreground">
                                {saved}
                            </p>
                        )}

                        <Button type="submit" disabled={update.isPending}>
                            {update.isPending ? "Đang lưu…" : "Lưu cấu hình"}
                        </Button>
                    </FieldGroup>
                </form>
            </CardContent>
        </Card>
    )
}
