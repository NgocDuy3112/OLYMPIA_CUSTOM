import { useMemo, type CSSProperties, type ElementType } from "react"
import katex from "katex"
import { cn } from "cn"
import { parseMath, type MathPiece } from "../lib/math"

const HTML_CACHE = new Map<string, string | null>()
const HTML_CACHE_MAX = 600

function renderTeX(tex: string, display: boolean): string | null {
    const key = `${display ? "d" : "i"}:${tex}`
    const cached = HTML_CACHE.get(key)
    if (cached !== undefined) return cached
    let html: string | null
    try {
        html = katex.renderToString(tex, {
            displayMode: display,
            throwOnError: true,
            strict: "ignore",
            trust: false,
            output: "html",
        })
    } catch {
        html = null
    }
    if (HTML_CACHE.size > HTML_CACHE_MAX) HTML_CACHE.clear()
    HTML_CACHE.set(key, html)
    return html
}

function pieceNode(piece: MathPiece, index: number) {
    if (piece.kind === "text") return piece.value
    const html = renderTeX(piece.tex, piece.display)
    if (html === null) return piece.source
    return (
        <span
            key={`math-${index}`}
            className={cn(piece.display && "my-1 block")}
            dangerouslySetInnerHTML={{ __html: html }}
        />
    )
}

export function MathText({ text, className, style, title, as }: {
    text: string | null | undefined
    className?: string
    style?: CSSProperties
    title?: string
    as?: ElementType
}) {
    const value = text ?? ""
    const pieces = useMemo(() => parseMath(value), [value])
    const Tag = (as ?? "span") as ElementType
    if (pieces.length === 0) return <Tag className={className} style={style} title={title} />
    return (
        <Tag className={className} style={style} title={title}>
            {pieces.map(pieceNode)}
        </Tag>
    )
}
