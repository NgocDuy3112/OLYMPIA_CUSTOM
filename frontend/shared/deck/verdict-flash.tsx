import { type ReactNode } from "react"
import { Check, X } from "lucide-react"
import { FlashRing } from "./flash-mark"
import { TYPE, pt } from "./geometry"
import { fmtDelta, type VerdictFlash } from "./score-flash"

function VerdictMark({ correct, size }: { correct: boolean; size: number }) {
    const Icon = correct ? Check : X
    return (
        <span className="flash-mark" style={{ width: pt(size), height: pt(size) }}>
            <FlashRing />
            <Icon className="flash-icon" strokeWidth={3} aria-hidden />
        </span>
    )
}

export function VerdictFlashLayer({ flash, points, size }: {
    flash: VerdictFlash | null
    points: number
    size?: number
}) {
    if (!flash) return null
    const correct = flash.correct
    const markSize = size ? size * 0.85 : TYPE.mark
    let tone = "verdict-flash-bad"
    if (correct) tone = "verdict-flash-good"
    let word = "Sai"
    if (correct) word = "Đúng"
    // A verdict that pays nothing has no delta to print: the mark alone says it.
    let label = word + ", tổng " + points
    let deltaNode: ReactNode = null
    if (flash.delta !== 0) {
        label = word + ", " + fmtDelta(flash.delta) + " điểm, tổng " + points
        deltaNode = (
            <span className="flash-rise font-display font-bold leading-none tabular-nums" style={{ fontSize: size ? pt(size * 0.6) : pt(TYPE.value) }}>
                {fmtDelta(flash.delta)}
            </span>
        )
    }
    return (
        <span
            key={flash.seq}
            className={"verdict-flash " + tone + " absolute inset-0 z-10 flex flex-col items-center justify-center gap-[0.4cqw]"}
            role="status"
            aria-live="polite"
            aria-label={label}
        >
            <VerdictMark correct={correct} size={markSize} />
            {deltaNode}
        </span>
    )
}
