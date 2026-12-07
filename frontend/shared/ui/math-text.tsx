import { useMemo, type CSSProperties, type ElementType } from "react"
import katex from "katex"
import { cn } from "cn"
import { parseMath, type MathPiece } from "../lib/math"

const HTML_CACHE = new Map<string, string | null>()
const HTML_CACHE_MAX = 600

/**
 * KaTeX output is cached by (mode, tex): the same question is re-rendered on every
 * frame of the operator console and on every keystroke of the author form, and
 * `renderToString` is the expensive half of that.
 */
function renderTeX(tex: string, display: boolean): string | null {
    const key = `${display ? "d" : "i"}:${tex}`
    const cached = HTML_CACHE.get(key)
    if (cached !== undefined) return cached
    let html: string | null
    try {
        html = katex.renderToString(tex, {
            displayMode: display,
            // A broken formula falls back to the raw source text (see MathPiece.source)
            // instead of KaTeX's red error state — authors read it as content, not as a crash.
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
            // KaTeX escapes the TeX source itself and `trust: false` blocks \href/\htmlClass.
            dangerouslySetInnerHTML={{ __html: html }}
        />
    )
}

/**
 * Renders question content with inline/block LaTeX.
 *
 * Accepted syntax: `$…$`, `\(…\)`, `$$…$$`, `\[…\]` and bare `\begin{env}…\end{env}`.
 * Un-delimited formulas are recognised only when they are unambiguous, so prose
 * ("pH", "DNA", "12/03/2026") is never italicised by accident.
 */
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
