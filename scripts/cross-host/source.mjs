/**
 * Reading the frontend: which files each app actually bundles, and what paths they can call.
 *
 * The import graph is the part that makes the contract honest — "this file runs on gameplay"
 * is followed from gameplay's own source, not inferred from a folder name. The literal
 * scanner is comment-aware on purpose: a path quoted in a doc comment (`/portal/auth/me`) is
 * prose, and flagging prose is how a check earns its way onto the ignore list.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { FRONTEND } from "./manifest.mjs"

const SOURCE_EXT = /\.tsx?$/
const SKIP = /(^|\/)(tests?|node_modules|dist|bin|obj)(\/|$)|\.test\.tsx?$/
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)["'`]([^"'`]+)["'`]/g
const NETWORK_CALL = /(?<![.\w$])(api|apiInner|uploadWithProgress|useSocketStream|useHubInvoker|fetch)\s*(?:<[^()]*?>)?\s*\(/g

function walk(dir) {
    if (!existsSync(dir)) return []
    const out = []
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (SKIP.test(full.replace(FRONTEND, ""))) continue
        if (entry.isDirectory()) out.push(...walk(full))
        else if (SOURCE_EXT.test(entry.name)) out.push(full)
    }
    return out
}

function resolveImport(from, specifier, app) {
    let base
    if (specifier.startsWith("@shared/")) base = path.join(FRONTEND, "shared", specifier.slice(7))
    else if (specifier.startsWith("@/")) base = path.join(FRONTEND, "apps", app, "src", specifier.slice(2))
    else if (specifier.startsWith(".")) base = path.resolve(path.dirname(from), specifier)
    else return null
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
        if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
    }
    return null
}

/** Which files each app actually bundles: imports followed from the app's own source. */
function reachable(app) {
    const seen = new Set()
    const stack = [...walk(path.join(FRONTEND, "apps", app, "src"))]
    while (stack.length > 0) {
        const file = stack.pop()
        if (seen.has(file)) continue
        seen.add(file)
        const source = readFileSync(file, "utf8")
        for (const match of source.matchAll(IMPORT)) {
            const resolved = resolveImport(file, match[1], app)
            if (resolved && !seen.has(resolved)) stack.push(resolved)
        }
    }
    return seen
}

/** A literal's text up to its first `${`, which is all a path check needs. */
function readLiteral(source, start) {
    const quote = source[start]
    let text = ""
    let depth = 0
    let i = start + 1
    while (i < source.length) {
        const char = source[i]
        if (char === "\\") {
            text += source[i + 1] ?? ""
            i += 2
            continue
        }
        if (quote === "`") {
            if (char === "$" && source[i + 1] === "{") {
                depth += 1
                i += 2
                continue
            }
            if (depth > 0) {
                if (char === "{") depth += 1
                else if (char === "}") depth -= 1
                i += 1
                continue
            }
        }
        if (char === quote) return { text, next: i + 1 }
        text += char
        i += 1
    }
    return { text, next: source.length }
}

/**
 * Every string and template literal in a file, positioned, with comments skipped — a path
 * quoted in a doc comment (`/portal/auth/me`) is prose, not a call.
 */
function scanSource(source) {
    const literals = []
    const comments = []
    let i = 0
    while (i < source.length) {
        const char = source[i]
        if (char === "/" && source[i + 1] === "/") {
            const end = source.indexOf("\n", i)
            const stop = end < 0 ? source.length : end
            comments.push([i, stop])
            i = stop + 1
            continue
        }
        if (char === "/" && source[i + 1] === "*") {
            const end = source.indexOf("*/", i + 2)
            const stop = end < 0 ? source.length : end + 2
            comments.push([i, stop])
            i = stop
            continue
        }
        if (char === '"' || char === "'" || char === "`") {
            const { text, next } = readLiteral(source, i)
            literals.push({ text, start: i })
            i = next
            continue
        }
        i += 1
    }
    return { literals, comments }
}

/** The path a network call is handed, if it is handed a literal rather than a variable. */
function callsOf(source) {
    const { literals, comments } = scanSource(source)
    const inComment = (at) => comments.some(([from, to]) => at >= from && at < to)
    const found = []
    NETWORK_CALL.lastIndex = 0
    for (const match of source.matchAll(NETWORK_CALL)) {
        if (inComment(match.index)) continue
        const after = match.index + match[0].length
        const literal = literals.find((entry) => entry.start >= after && entry.start < after + 12)
        if (literal) found.push(literal.text)
    }
    return found
}

export { callsOf, reachable, scanSource }
