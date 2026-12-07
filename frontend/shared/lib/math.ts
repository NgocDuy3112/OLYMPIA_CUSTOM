/**
 * LaTeX splitting for every surface that shows question content.
 *
 * The parser is deliberately conservative about *bare* formulas: only runs of
 * tokenised "mathy" text that carry a real signal (`^`, `_`, `{`, `}`, `\`, `=`,
 * a comparison, or an operator next to a variable) are promoted to math. That
 * keeps "pH", "DNA", "COVID-19" or a date like "12/03/2026" as plain text —
 * italicising a word is a visible bug, while a missed formula is not.
 */

export type MathPiece =
    | { kind: "text"; value: string }
    | { kind: "math"; tex: string; display: boolean; source: string }

type Delimiter = { open: string; close: string; display: boolean }

const DELIMITERS: Delimiter[] = [
    { open: "$$", close: "$$", display: true },
    { open: "\\[", close: "\\]", display: true },
    { open: "\\(", close: "\\)", display: false },
    { open: "$", close: "$", display: false },
]

const ENV_START = "\\begin{"

/** `\` escapes the next character, so `\$5` is a literal dollar and `\\$` is a line break plus a delimiter. */
function isEscaped(text: string, index: number): boolean {
    let slashes = 0
    let i = index - 1
    while (i >= 0 && text[i] === "\\") {
        slashes += 1
        i -= 1
    }
    return slashes % 2 === 1
}

function indexOfUnescaped(text: string, needle: string, from: number): number {
    let i = from
    while (i < text.length) {
        if (text.startsWith(needle, i) && !isEscaped(text, i)) return i
        i += 1
    }
    return -1
}

/**
 * Closing `$` for inline math, following the same guards KaTeX's auto-render uses:
 * no line break inside, no whitespace before it, and no digit right after it
 * (so "giá $5 và $10" never turns into a formula).
 */
function inlineCloseIndex(text: string, from: number): number {
    let i = from
    while (i < text.length) {
        const ch = text[i]
        if (ch === "\n") return -1
        if (ch === "\\") {
            i += 2
            continue
        }
        if (ch === "$") {
            const before = text[i - 1] ?? ""
            const after = text[i + 1] ?? ""
            if (/\s/.test(before)) {
                i += 1
                continue
            }
            if (after !== "" && /[0-9]/.test(after)) {
                i += 1
                continue
            }
            return i
        }
        i += 1
    }
    return -1
}

function readEnv(text: string, index: number): { env: string; bodyStart: number } | null {
    if (!text.startsWith(ENV_START, index)) return null
    const nameStart = index + ENV_START.length
    const nameEnd = text.indexOf("}", nameStart)
    if (nameEnd === -1) return null
    const env = text.slice(nameStart, nameEnd).trim()
    if (env === "" || /[^A-Za-z*]/.test(env)) return null
    return { env, bodyStart: nameEnd + 1 }
}

function matchAt(text: string, index: number): { piece: MathPiece; next: number } | null {
    if (isEscaped(text, index)) return null

    const env = readEnv(text, index)
    if (env) {
        const closeTag = `\\end{${env.env}}`
        const close = indexOfUnescaped(text, closeTag, env.bodyStart)
        if (close === -1) return null
        return {
            piece: {
                kind: "math",
                tex: text.slice(index, close + closeTag.length),
                display: true,
                source: text.slice(index, close + closeTag.length),
            },
            next: close + closeTag.length,
        }
    }

    for (const delimiter of DELIMITERS) {
        if (!text.startsWith(delimiter.open, index)) continue
        const bodyStart = index + delimiter.open.length
        if (delimiter.open === "$" && (text[bodyStart] === undefined || /\s/.test(text[bodyStart]))) continue
        const close =
            delimiter.open === "$"
                ? inlineCloseIndex(text, bodyStart)
                : indexOfUnescaped(text, delimiter.close, bodyStart)
        if (close === -1 || close === bodyStart) continue
        const tex = text.slice(bodyStart, close)
        if (tex.trim() === "") continue
        return {
            piece: {
                kind: "math",
                tex,
                display: delimiter.display,
                source: text.slice(index, close + delimiter.close.length),
            },
            next: close + delimiter.close.length,
        }
    }

    return null
}

/** Characters a bare formula may be built from — any Vietnamese diacritic or a long word disqualifies it. */
const MATHY_TOKEN = /^[A-Za-z0-9\\{}^_()[\]<>+\-*/|.,:!=≤≥×÷·]+$/
const LETTER_RUN = /[A-Za-z]+/g
const MAX_TOKEN = 48

function isMathyToken(token: string): boolean {
    if (token === "" || token.length > MAX_TOKEN) return false
    if (!MATHY_TOKEN.test(token)) return false
    for (const run of token.match(LETTER_RUN) ?? []) {
        if (run.length > 2) return false
    }
    return true
}

function hasMathSignal(chunk: string, tokens: number): boolean {
    // "v =" on its own is a dangling operator, not a formula — it belongs to whatever
    // follows, which is parsed separately (often as an explicit $…$ block).
    if (/[=+\-*/<>≤≥|·×÷]\s*$/.test(chunk)) return false
    if (/[\\^_{}=<>≤≥]/.test(chunk)) return true
    const operator = /[+\-*/|×÷·]/.test(chunk)
    if (!operator) return false
    return /[A-Za-z]/.test(chunk) || tokens > 1
}

/** Splits plain text into text / bare-formula pieces, one run of mathy tokens at a time. */
function splitBare(text: string): MathPiece[] {
    const out: MathPiece[] = []
    const parts = text.split(/(\s+)/)
    let pending: string[] = []
    let pendingTokens = 0

    const pushText = (value: string) => {
        if (value === "") return
        const last = out[out.length - 1]
        if (last && last.kind === "text") last.value += value
        else out.push({ kind: "text", value })
    }

    const flushPending = () => {
        if (pending.length === 0) return
        const chunk = pending.join("")
        if (chunk.trim() !== "" && hasMathSignal(chunk, pendingTokens)) {
            out.push({ kind: "math", tex: chunk.trim(), display: false, source: chunk })
        } else {
            pushText(chunk)
        }
        pending = []
        pendingTokens = 0
    }

    for (const part of parts) {
        if (part === "") continue
        const isGap = /^\s+$/.test(part)
        if (isGap) {
            // A run only continues across a single space: a line break ends it.
            if (part === " " && pending.length > 0) {
                pending.push(part)
                continue
            }
            flushPending()
            pushText(part)
            continue
        }
        if (isMathyToken(part)) {
            pending.push(part)
            pendingTokens += 1
            continue
        }
        flushPending()
        pushText(part)
    }
    flushPending()
    return out
}

/** Turns raw authoring text into text / math pieces ready to render. */
export function parseMath(text: string): MathPiece[] {
    if (text === "") return []
    const out: MathPiece[] = []
    let buffer = ""

    const flushText = () => {
        if (buffer === "") return
        out.push(...splitBare(buffer))
        buffer = ""
    }

    let i = 0
    while (i < text.length) {
        if (text[i] === "\\" && text[i + 1] === "$") {
            buffer += "$"
            i += 2
            continue
        }
        const hit = matchAt(text, i)
        if (hit) {
            flushText()
            out.push(hit.piece)
            i = hit.next
            continue
        }
        buffer += text[i]
        i += 1
    }
    flushText()
    return mergeText(out)
}

/** Adjacent text pieces read as one string, and React can render it as one node. */
function mergeText(pieces: MathPiece[]): MathPiece[] {
    const out: MathPiece[] = []
    for (const piece of pieces) {
        const last = out[out.length - 1]
        if (piece.kind === "text" && last && last.kind === "text") {
            last.value += piece.value
            continue
        }
        out.push(piece)
    }
    return out
}

/** True when the text carries any math at all — lets callers skip syntax highlighting work. */
export function hasMath(text: string): boolean {
    if (text === "") return false
    return parseMath(text).some((piece) => piece.kind === "math")
}
