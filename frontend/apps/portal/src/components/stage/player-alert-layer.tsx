import { useEffect, useRef, useState } from "react"
import {
    playerAlertText,
    subscribePlayerAlert,
    type PlayerAlert,
} from "@shared/http/player-alert"

const VISIBLE_MS = 15_000
const MAX_ON_SCREEN = 3

interface ShownAlert extends PlayerAlert {
    key: number
}

function timeOf(at: string): string {
    const date = new Date(at)
    if (Number.isNaN(date.getTime())) return ""
    return date.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    })
}

export function PlayerAlertLayer() {
    const [alerts, setAlerts] = useState<ShownAlert[]>([])
    const seq = useRef(0)

    useEffect(() => {
        const timers = new Set<number>()
        const unsubscribe = subscribePlayerAlert((alert) => {
            seq.current += 1
            const shown: ShownAlert = { ...alert, key: seq.current }
            setAlerts((current) => [...current, shown].slice(-MAX_ON_SCREEN))
            const timer = window.setTimeout(() => {
                timers.delete(timer)
                setAlerts((current) => current.filter((item) => item.key !== shown.key))
            }, VISIBLE_MS)
            timers.add(timer)
        })
        return () => {
            unsubscribe()
            for (const timer of timers) window.clearTimeout(timer)
        }
    }, [])

    if (alerts.length === 0) return null

    return (
        <div
            aria-label="Cảnh báo từ máy thí sinh"
            className="pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-sm flex-col gap-2"
        >
            {alerts.map((alert) => (
                <p
                    key={alert.key}
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-background/95 px-3 py-2 text-sm shadow-lg backdrop-blur"
                >
                    <span className="font-semibold text-foreground">{alert.name}</span>
                    <span className="text-destructive"> — {playerAlertText(alert)}</span>
                    <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                        {timeOf(alert.at)}
                    </span>
                </p>
            ))}
        </div>
    )
}
