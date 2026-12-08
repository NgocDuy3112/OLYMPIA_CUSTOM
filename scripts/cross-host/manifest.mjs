/**
 * `deploy/hosts.json` and the little vocabulary every other module shares: which apps exist,
 * which prefixes exist, and whether a URL sits under one of them.
 */

import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
export const FRONTEND = path.join(REPO, "frontend")
export const APPS = ["portal", "gameplay", "results", "audience"]

export const manifest = JSON.parse(readFileSync(path.join(REPO, "deploy/hosts.json"), "utf8"))
export const HOSTS = Object.keys(manifest.hosts)

/** Every prefix any host forwards. */
export const PREFIXES = [...new Set(Object.values(manifest.hosts).flatMap((host) => host.forward))]

/** The host that serves an app — one app per host, which is what makes that app's code "run there". */
export const hostOfApp = Object.fromEntries(HOSTS.map((host) => [manifest.hosts[host].app, host]))

/** Is `url` under one of `prefixes`? Exact, or a real path segment of it — never `/apix`. */
export const covers = (prefixes, url) =>
    prefixes.some((prefix) => url === prefix || url.startsWith(`${prefix}/`) || url.startsWith(`${prefix}?`))
