import { Badge } from "@shared/ui/badge"
import { Card, CardContent } from "@shared/ui/card"
import { cn } from "cn"
import type { Match } from "@shared/results/types"
import { Trophy } from "lucide-react"
import { STATUS_LABEL, STATUS_VARIANT } from "./status"
import { SOLID_SURFACE } from "@shared/ui/solid"

interface MatchCardProps {
    match: Match
    featured?: boolean
    onOpen?: () => void
}

export function MatchCard({ match, featured = false, onOpen }: MatchCardProps) {
    const players = match.players
    const isLive = (match.status === "LIVE")
    let winnerId: string | undefined = undefined
    if (match.status === "FINISHED") winnerId = match.players.find((p) => p.rank === 1)?.id
    let cardRole: "button" | undefined = undefined
    let cardTabIndex: number | undefined = undefined
    if (onOpen) {
        cardRole = "button"
        cardTabIndex = 0
    }

    return (
        <Card
            size="sm"
            className={cn(
                SOLID_SURFACE,
                isLive && "ring-1 ring-destructive/40",
                featured && "ring-2 ring-destructive",
                onOpen && "cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring"
            )}
            role={cardRole}
            tabIndex={cardTabIndex}
            onClick={onOpen}
            onKeyDown={onOpen ? (event) => {
                if (event.key !== "Enter" && event.key !== " ") return
                event.preventDefault()
                onOpen()
            } : undefined}
        >
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:gap-5">
                <div className="flex shrink-0 flex-row items-center justify-center gap-3 self-stretch border-b border-border pb-2 sm:w-36 sm:flex-col sm:border-b-0 sm:border-r sm:gap-1 sm:pb-0 sm:pr-4">
                    <h3 className="font-heading text-lg font-semibold leading-tight">
                        {match.round}
                    </h3>
                    <span className="text-sm font-semibold tabular-nums text-muted-foreground">
                        {match.startTime}
                    </span>
                    <Badge variant={STATUS_VARIANT[match.status]}>
                        {isLive && (
                            <span
                                className="size-1.5 animate-pulse rounded-full bg-current"
                                aria-hidden
                            />
                        )}
                        {STATUS_LABEL[match.status]}
                    </Badge>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <ul className="flex flex-col gap-1">
                        {players.map((player) => {
                            const isWinner = player.id === winnerId
                            let scoreSlot: number | string = player.score ?? 0
                            if (match.status === "UPCOMING") scoreSlot = "-"

                            return (
                                <li
                                    key={player.id}
                                    className={cn(
                                        "flex items-center gap-3 rounded-md px-2 py-2",
                                        isLive && player.rank === 1 && "font-medium"
                                    )}
                                >
                                    <span className="min-w-0 flex-1 truncate">
                                        {player.name}
                                    </span>
                                    {isWinner && (
                                        <Badge variant="default" className="shrink-0 gap-1">
                                            <Trophy className="size-3" aria-hidden />
                                            Nhất trận đấu
                                        </Badge>
                                    )}
                                    <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground">
                                        {scoreSlot}
                                    </span>
                                </li>
                            )
                        })}
                    </ul>
                </div>
            </CardContent>
        </Card>
    )
}