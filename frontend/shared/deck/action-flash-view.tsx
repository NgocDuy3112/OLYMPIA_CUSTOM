import {
    ArrowRight,
    Bell,
    BellRing,
    Eye,
    Hand,
    KeyRound,
    Lock,
    Search,
    Sparkles,
    Star,
    Swords,
    Timer,
    type LucideIcon,
} from "lucide-react"
import { TYPE, pt } from "./geometry"
import { FlashRing } from "./flash-mark"
import type { ActionFlash, ActionFlashKind } from "./action-flash"

type ActionTone = "good" | "bad" | "info"

interface ActionCue {
    tone: ActionTone
    icon: LucideIcon
    label: string
}

/**
 * One cue per action, in the same tones as the verdict mark: green for what the
 * operator grants, red for what it closes, the room's blue for what moves the turn.
 */
const CUES: Record<ActionFlashKind, ActionCue> = {
    "power-star": { tone: "good", icon: Star, label: "Ngôi sao hy vọng" },
    "power-assign": { tone: "good", icon: Swords, label: "Chỉ định đối kháng" },
    "keyword-correct": { tone: "good", icon: KeyRound, label: "Từ khoá đúng" },
    "keyword-wrong": { tone: "bad", icon: KeyRound, label: "Từ khoá sai" },
    "open-question": { tone: "info", icon: Eye, label: "Mở câu hỏi" },
    reveal: { tone: "info", icon: Sparkles, label: "Hiện trả lời" },
    "start-clock": { tone: "info", icon: Timer, label: "Đếm giờ" },
    "open-buzz": { tone: "info", icon: Bell, label: "Mở chuông" },
    buzz: { tone: "info", icon: BellRing, label: "Đã bấm chuông" },
    turn: { tone: "info", icon: ArrowRight, label: "Lượt mới" },
    "next-question": { tone: "info", icon: ArrowRight, label: "Câu tiếp" },
    "open-hint": { tone: "info", icon: Search, label: "Mở gợi ý" },
    "hint-window": { tone: "info", icon: Timer, label: "Đếm giờ gợi ý" },
    "keyword-window": { tone: "info", icon: Timer, label: "Đếm giờ từ khoá" },
    "lock-hints": { tone: "bad", icon: Lock, label: "Chốt gợi ý" },
    "select-seat": { tone: "info", icon: Hand, label: "Chọn thí sinh" },
}

function actionFlashLabel(flash: ActionFlash): string {
    const label = CUES[flash.kind].label
    if (flash.detail === null) return label
    return label + " — " + flash.detail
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
