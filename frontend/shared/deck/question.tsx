import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { DECK_PAD, TYPE, pt } from "./geometry"
import { Badges, CardHeader, MainCard } from "./primitives"
import { MathText } from "../ui/math-text"

const buildRevealProps = (onReveal?: () => void) => {
    if (!onReveal) return {}
    return {
        role: "button",
        tabIndex: 0,
        "aria-label": "Mở câu hỏi",
        title: "Nhấn để mở câu hỏi",
        onClick: onReveal,
        onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault()
                onReveal()
            }
        },
    }
}

export function QuestionBlock({ question, media, mediaHint = "hình ảnh câu hỏi", onReveal }: {
    question: string | null
    media?: { url: string; type: string } | null
    mediaHint?: string
    onReveal?: () => void
}) {
    const revealProps = buildRevealProps(onReveal)
    let mediaPad = ""
    if (media) mediaPad = "pr-[1.2cqw]"
    let revealCls = ""
    if (onReveal) revealCls = "cursor-pointer rounded-xl ring-1 ring-transparent transition hover:ring-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    return (
        <div
            className={`flex min-h-0 flex-1 items-end gap-[1.4cqw] ${mediaPad} ${revealCls}`}
            {...revealProps}
        >
            <MathText
                as="p"
                className={`min-w-0 self-start flex-1 font-sans font-medium leading-snug text-foreground`}
                style={{ fontSize: pt(TYPE.question), ...DECK_PAD }}
                text={question ?? ""}
            />
            {media && <MediaWell media={media} mediaHint={mediaHint} />}
        </div>
    )
}

function MediaWell({ media, mediaHint }: { media: { url: string; type: string }; mediaHint: string }) {
    const [broken, setBroken] = useState(false)
    const wellClass =
        "ml-auto h-fit min-w-0 flex-1 self-end overflow-hidden rounded-2xl bg-muted ring-1 ring-border flex items-end justify-end"

    // The clip starts the moment the well mounts — that mount IS the reveal, the
    // same way an image simply appears. keying on the url gives every question a
    // fresh element, so a re-reveal or a swapped question replays from the top
    // instead of resuming where the last one stopped.
    if (media.type === "video" && !broken) {
        return (
            <div className={wellClass}>
                <AutoplayVideo key={media.url} url={media.url} onError={() => setBroken(true)} />
            </div>
        )
    }

    if (media.type !== "image" || broken) {
        let mediaText = `media: ${media.type}`
        if (broken) mediaText = mediaHint
        return (
            <div className={`${wellClass} items-center justify-center px-[2cqw] py-[1.4cqw]`}>
                <span className="font-sans text-muted-foreground" style={{ fontSize: pt(TYPE.bodySm) }}>
                    {mediaText}
                </span>
            </div>
        )
    }

    return (
        <div className={wellClass}>
            <img
                src={media.url}
                alt=""
                className="block max-h-[30cqw] max-w-full object-contain"
                onError={() => setBroken(true)}
            />
        </div>
    )
}

// Autoplay WITH sound is only granted while the operator's reveal click is still
// the active gesture; when the browser refuses we retry muted (muted autoplay is
// always allowed) so the clip never sits frozen behind a press nobody was asked
// for. No native controls: the browser's bar carries a seek bar and a volume
// slider, and a question clip is not something the room may scrub or re-level.
function AutoplayVideo({ url, onError }: { url: string; onError: () => void }) {
    const ref = useRef<HTMLVideoElement>(null)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const start = () => {
            try {
                return Promise.resolve(el.play())
            } catch {
                // play() only throws where it is unimplemented (the test env).
                return Promise.resolve(undefined)
            }
        }
        void start().catch(() => {
            el.muted = true
            void start().catch(() => {})
        })
    }, [url])

    return (
        <video
            ref={ref}
            key={url}
            src={url}
            playsInline
            className="block max-h-[30cqw] max-w-full"
            onError={onError}
        />
    )
}

export function KeywordLengthBanner({ length, kind, code, onClick }: { length: number | null; kind?: string; code?: string | null; onClick?: () => void }) {
    if (length === null) return null
    let unit = "ký tự"
    if (kind === "digits") unit = "chữ số"
    else if (kind === "letters") unit = "chữ cái"
    return (
        <button
            type="button"
            onClick={onClick}
            title={onClick ? "HIỆN TRẢ LỜI từ khoá" : undefined}
            className="flex h-31.25 shrink-0 items-center justify-center gap-[1.5cqw] rounded-2xl bg-card px-[2cqw] shadow-md ring-2 ring-primary/30 transition hover:ring-primary/60"
        >
            {code !== null && code !== undefined && code !== "" ? (
                <span className="font-display font-bold uppercase tracking-wide text-primary" style={{ fontSize: pt(TYPE.timer) }}>
                    {code}
                </span>
            ) : (
                <span className="font-display font-bold uppercase tracking-wide text-foreground" style={{ fontSize: pt(TYPE.timer) }}>
                    Mật mã gồm có {length} {unit}
                </span>
            )}
        </button>
    )
}

// The card's size is a prop, not a class merged in afterwards: two sizing classes on
// one element leave the winner to stylesheet order, which is how a card meant to be
// 150px ended up fighting a 600px default. Every caller that wants its own names it
// here — a fixed height like the default, or `flex-1` for a round that shares the
// column with bars above it (Giải mã) and should still take every pixel left over.
export const CARD_H = "h-[790px]"

export function QuestionCard({ round, mode, size, mid, right, question, media, face, onReveal, className, height = CARD_H, children }: {
    round: string
    mode?: string
    size?: number
    mid?: ReactNode
    right?: ReactNode
    question?: string | null
    media?: { url: string; type: string } | null
    face?: ReactNode
    onReveal?: () => void
    className?: string
    height?: string
    children?: ReactNode
}) {
    return (
        <MainCard className={`${height} ${className ?? ""}`}>
            <CardHeader
                left={<Badges round={round} mode={mode} size={size} />}
                mid={mid}
                right={right}
            />
            {children ?? <QuestionBlock question={question ?? null} media={media} onReveal={onReveal} />}
            {face}
        </MainCard>
    )
}

export function AudienceFace({ options }: { options: Array<{ id: string; text: string }> }) {
    if (options.length === 0) return null
    return (
        <div className="flex shrink-0 flex-col gap-[0.5cqw] rounded-xl bg-muted/60 px-[1.4cqw] py-[0.9cqw] ring-1 ring-border">
            <span
                className="font-sans font-bold uppercase tracking-wide text-muted-foreground"
                style={{ fontSize: pt(TYPE.label) }}
            >
                Khán giả chọn
            </span>
            <div className="grid grid-cols-2 gap-[0.6cqw] sm:grid-cols-4">
                {options.map((option, index) => (
                    <span
                        key={option.id}
                        className="flex items-center justify-center gap-[0.5cqw] rounded-lg bg-background px-[0.8cqw] py-[0.6cqw] text-center font-sans font-semibold text-foreground ring-1 ring-border"
                        style={{ fontSize: pt(TYPE.body) }}
                    >
                        <b>{String.fromCharCode(65 + index)}.</b>
                        <MathText className="min-w-0 truncate" text={option.text} />
                    </span>
                ))}
            </div>
        </div>
    )
}
