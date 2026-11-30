import {
    KeyRound,
    Lock,
    Star,
    Swords,
    type LucideIcon,
} from "lucide-react"
import { TYPE, pt } from "./geometry"
import { FlashRing } from "./flash-mark"
import type { ActionFlash, ActionFlashKind } from "./action-flash"

type ActionTone = "good" | "bad"

interface ActionCue {
    tone: ActionTone
    icon: LucideIcon
    label: string
}

/**
 * One cue per action, in the same tones as the verdict mark: green for what the
 * operator grants, red for what it closes. The moves of the round carry no cue
 * — the match log and the buttons say them.
 */
const CUES: Record<ActionFlashKind, ActionCue> = {
    "power-star": { tone: "good", icon: Star, label: "Ngôi sao hy vọng" },
    "power-assign": { tone: "good", icon: Swords, label: "Chỉ định đối kháng" },
    "keyword-correct": { tone: "good", icon: KeyRound, label: "Từ khoá đúng" },
    "keyword-wrong": { tone: "bad", icon: KeyRound, label: "Từ khoá sai" },
    "lock-hints": { tone: "bad", icon: Lock, label: "Chốt gợi ý" },
}

function actionFlashLabel(flash: ActionFlash): string {
    const label = CUES[flash.kind].label
    if (flash.detail === null) return label
    return label + " — " + flash.detail
}

/**
 * The cue for the action that just landed, drawn on the card of the player it
 * happened to.
 *
 * It plays the same ring and the same label as the stage cue, scaled down to a
 * rail card: the operator reads "Chỉ định đối kháng — An" on An's own card, not in
 * the middle of the stage where it covers the question.
 */
export function CardActionCue({ flash }: { flash: ActionFlash }) {
    const cue = CUES[flash.kind]
    const Icon = cue.icon
    return (
        <span
            key={flash.seq}
            data-action-cue=""
            className={`verdict-flash action-flash-${cue.tone} pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-[0.25cqw]`}
            role="status"
            aria-live="polite"
            aria-label={actionFlashLabel(flash)}
        >
            <span className="flash-mark" style={{ width: pt(TYPE.digit), height: pt(TYPE.digit) }}>
                <FlashRing />
                <Icon className="flash-icon" strokeWidth={3} aria-hidden />
            </span>
            <span
                className="flash-rise max-w-full truncate px-[0.3cqw] font-display font-bold uppercase leading-none tracking-wide"
                style={{ fontSize: pt(TYPE.micro) }}
            >
                {cue.label}
            </span>
        </span>
    )
}

/**
 * The cue for the action that just landed.
 *
 * It sits over the stage and takes no pointer events, so the strip underneath
 * stays pressable for the whole beat — a flash never costs the operator a click.
 */
export function ActionFlashLayer({ flash, size = TYPE.hero }: {
    flash: ActionFlash | null
    size?: number
}) {
    if (flash === null) return null
    const cue = CUES[flash.kind]
    const Icon = cue.icon
    return (
        <span
            key={flash.seq}
            className={`action-flash action-flash-${cue.tone}`}
            role="status"
            aria-live="polite"
            aria-label={actionFlashLabel(flash)}
        >
            <span className="flash-mark" style={{ width: pt(size), height: pt(size) }}>
                <FlashRing />
                <Icon className="flash-icon" strokeWidth={3} aria-hidden />
            </span>
            <span className="flash-rise flex flex-col items-center gap-[0.2cqw]">
                <span className="font-display font-bold uppercase leading-none tracking-wide" style={{ fontSize: pt(TYPE.title) }}>
                    {cue.label}
                </span>
                {flash.detail !== null && (
                    <span className="font-sans font-semibold leading-none text-foreground/80" style={{ fontSize: pt(TYPE.bodySm) }}>
                        {flash.detail}
                    </span>
                )}
            </span>
        </span>
    )
}
