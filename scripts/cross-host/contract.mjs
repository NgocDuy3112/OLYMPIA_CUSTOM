/**
 * The contract: every API path the frontend can reach must sit under a prefix that every host
 * running that code forwards.
 *
 * Shared code is the strict case, and it is the case that broke: `/spectate` lived in
 * `shared/lib/audience-live.ts`, which ships to gameplay and audience, but only some hosts
 * forwarded the prefix. `./source.mjs` answers "does this file run there"; this file decides
 * what that means.
 */

import { readFileSync } from "node:fs"
import path from "node:path"
import { APPS, FRONTEND, PREFIXES, hostOfApp, manifest } from "./manifest.mjs"
import { fail, log, pass } from "./report.mjs"
import { callsOf, reachable, scanSource } from "./source.mjs"

const firstSegment = (literal) => `/${literal.split("?")[0].split("/").filter(Boolean)[0] ?? ""}`

/**
 * The manifest prefix a literal lives under, longest first: `/auth/google` is two segments,
 * and a check that only looked at the first one would call it `/auth` and miss the host that
 * forwards it.
 */
const prefixOf = (literal) =>
    [...PREFIXES]
        .sort((a, b) => b.length - a.length)
        .find((prefix) => literal === prefix || literal.startsWith(`${prefix}/`) || literal.startsWith(`${prefix}?`))

export function checkPaths() {
    log("contract — client paths vs deploy/hosts.json")

    const owners = new Map()
    for (const app of APPS) {
        for (const file of reachable(app)) {
            if (!owners.has(file)) owners.set(file, [])
            owners.get(file).push(app)
        }
    }

    const reported = new Set()
    const report = (label, literal, reason) => {
        const key = `${label}|${literal}`
        if (reported.has(key)) return
        reported.add(key)
        fail(label, `${literal} — ${reason}`)
    }
    /**
     * Literals that must not run on `apps`: they would hit a prefix those hosts never forward.
     * `requirePrefix` is for call sites — a network call under a prefix the manifest does not
     * know at all is the bug this whole file exists for, not something to skip.
     */
    const guard = (label, literal, apps, { requirePrefix = false } = {}) => {
        const prefix = prefixOf(literal)
        if (!prefix) {
            if (requirePrefix) {
                report(
                    label,
                    literal,
                    `no host in deploy/hosts.json forwards ${firstSegment(literal)} (network call without a proxy rule)`
                )
            }
            return
        }
        const missing = apps.filter((app) => !manifest.hosts[hostOfApp[app]].forward.includes(prefix))
        if (missing.length === 0) return
        const hosts = missing.map((app) => hostOfApp[app]).join(", ")
        report(label, literal, `runs on ${hosts}, which ${missing.length === 1 ? "does" : "do"} not forward ${prefix}`)
    }

    for (const [file, apps] of [...owners].sort()) {
        const source = readFileSync(file, "utf8")
        const label = path.relative(FRONTEND, file)
        for (const literal of callsOf(source)) guard(label, literal, apps, { requirePrefix: true })
        // Any literal under a forwarded prefix counts as an API path even when it is built in
        // a helper the call-site scan cannot follow (streamPathOf, queryFn, …).
        for (const { text } of scanSource(source).literals) guard(label, text, apps)
    }

    checkDevProxies()
    if (reported.size === 0) pass("every client path has a host that forwards it", `${owners.size} files, ${PREFIXES.length} prefixes`)
}

/**
 * The Vite proxies are the other half: a prefix the host forwards but Vite does not means
 * "works in production, breaks on a laptop", and a proxy for a prefix no host forwards is
 * dead weight that teaches the wrong shape (the `/spectate` rules that outlived the route).
 */
function checkDevProxies() {
    for (const app of APPS) {
        const config = `apps/${app}/vite.config.ts`
        const source = readFileSync(path.join(FRONTEND, config), "utf8")
        const proxied = [...source.matchAll(/["'`](\/[a-z][\w/-]*)["'`]\s*:\s*apiProxy/g)].map((m) => m[1])
        for (const prefix of manifest.hosts[hostOfApp[app]].forward) {
            if (manifest.probes[prefix] === null) continue
            if (!proxied.includes(prefix)) fail(config, `host forwards ${prefix} but Vite does not proxy it`)
        }
        for (const prefix of proxied) {
            if (!PREFIXES.includes(prefix)) fail(config, `proxies ${prefix}, which no host in deploy/hosts.json forwards`)
        }
    }
}
