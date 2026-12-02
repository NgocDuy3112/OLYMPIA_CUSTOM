import { Star } from "lucide-react"
import { TYPE, pt } from "./geometry"

export type TurnIconKind = "star"

const CUES: Record<TurnIconKind, { Icon: typeof Star; label: string; tone: string }> = {
    star: { Icon: Star, label: "Ngôi sao hy vọng", tone: "text-(--warning) fill-(--warning)" },
}

export function TurnIcon({ kind }: { kind: TurnIconKind }) {
    const cue = CUES[kind]
    const Icon = cue.Icon
    return (
        <span
            role="img"
            aria-label={cue.label}
            title={cue.label}
            className="icon-pop inline-flex shrink-0 items-center justify-center"
            style={{ fontSize: pt(TYPE.bodySm) }}
        >
            <Icon className={`size-[1.15em] icon-throb ${cue.tone}`} aria-hidden />
        </span>
    )
}
