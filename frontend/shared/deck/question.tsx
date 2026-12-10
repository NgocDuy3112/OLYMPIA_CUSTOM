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

function AutoplayVideo({ url, onError }: { url: string; onError: () => void }) {
    const ref = useRef<HTMLVideoElement>(null)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const start = () => {
            try {
                return Promise.resolve(el.play())
            } catch {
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
    const face = (
        <>
            {code !== null && code !== undefined && code !== "" ? (
                <span className="font-display font-bold uppercase tracking-wide text-foreground" style={{ fontSize: pt(TYPE.timer) }}>
                    {code}
                </span>
            ) : (
                <span className="font-display font-bold uppercase tracking-wide text-foreground" style={{ fontSize: pt(TYPE.timer) }}>
                    Mật mã gồm có {length} {unit}
                </span>
            )}
        </>
    )
    const shell = "flex h-31.25 shrink-0 items-center justify-center gap-[1.5cqw] rounded-2xl bg-card px-[2cqw] shadow-md ring-2 ring-primary/30"

    if (!onClick) {
        return (
            <div className={shell}>
                {face}
            </div>
        )
    }

    return (
        <button
            type="button"
            onClick={onClick}
            title="HIỆN TRẢ LỜI từ khoá"
            className={`${shell} transition hover:ring-primary/60`}
        >
            {face}
        </button>
    )
}

export const CARD_H = "h-[790px]"

export function QuestionCard({ round, mode, size, mid, right, question, media, onReveal, className, height = CARD_H, children }: {
    round: string
    mode?: string
    size?: number
    mid?: ReactNode
    right?: ReactNode
    question?: string | null
    media?: { url: string; type: string } | null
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
        </MainCard>
    )
}

