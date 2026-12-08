#!/usr/bin/env node
//
// Cross-host smoke — the test the LED bug deserved.
//
// The four apps are served from four hosts through one edge proxy, and that proxy lives
// outside this repo. Nothing in a unit test can see it, so on 2026-12-08 the LED died with
// "Cannot read properties of null (reading 'projection')": the deck asked the gameplay host
// for /spectate/... , the proxy had no rule for that prefix, the SPA answered index.html with
// HTTP 200, and the frontend read that as an empty view. Finding it took curl against
// production, one host at a time.
//
// This is that curl, made repeatable, against the contract in `deploy/hosts.json`:
//
//   contract  every API path the frontend can reach sits under a prefix that every host
//             running that code forwards (./cross-host/contract.mjs)
//   local     a proxy built from that manifest in front of a stub API and the four app
//             servers, plus a negative control that breaks it on purpose
//             (./cross-host/harness.mjs, ./cross-host/checks.mjs)
//   live      the same checks against the real hosts — run it after any edge-proxy edit
//             and before the show
//
// Usage:
//   node scripts/cross-host-smoke.mjs                 # contract + local harness
//   node scripts/cross-host-smoke.mjs --paths         # contract only
//   node scripts/cross-host-smoke.mjs --live --domain aoc.olympia-custom.io.vn
//
// Exit code is the number of failed checks (0 = green), so CI and a pre-show checklist can
// use it the same way.

import { checkHost } from "./cross-host/checks.mjs"
import { checkPaths } from "./cross-host/contract.mjs"
import { localBases } from "./cross-host/harness.mjs"
import { HOSTS } from "./cross-host/manifest.mjs"
import { collector, finish, log, pass, fail } from "./cross-host/report.mjs"

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const value = (name) => {
    const at = args.indexOf(name)
    return at >= 0 ? args[at + 1] : undefined
}

/**
 * The harness has to be able to fail. Drop /api on gameplay — the exact gap that blanked the
 * LED — and require the runtime check to name it; a run that stays green here proves nothing.
 */
async function negativeControl() {
    log("\nlocal harness — negative control (gameplay without /api must fail)")
    const broken = await localBases({ drop: { gameplay: ["/api"] } })
    const { caught, sink } = collector()
    try {
        await checkHost("gameplay", broken.bases.gameplay, sink)
    } finally {
        broken.stop()
    }
    const named = caught.find((line) => line.includes("SPA shell"))
    if (named) pass("a proxy missing /api is caught", named)
    else fail("a proxy missing /api is caught", `the checks stayed green: ${caught[0] ?? "no failure raised"}`)
}

async function main() {
    checkPaths()
    if (flag("--paths")) {
        finish()
        return
    }

    if (flag("--live")) {
        const domain = value("--domain")
        if (!domain) {
            log("error: --live needs --domain <apex>, e.g. --domain aoc.olympia-custom.io.vn")
            process.exitCode = 1
            return
        }
        log(`\nlive — https://<host>.${domain}`)
        for (const host of HOSTS) await checkHost(host, `https://${host}.${domain}`)
    } else {
        const { bases, stop } = await localBases()
        log("\nlocal harness — proxy built from deploy/hosts.json")
        try {
            for (const host of HOSTS) await checkHost(host, bases[host])
        } finally {
            stop()
        }
        await negativeControl()
    }

    finish()
}

main().catch((error) => {
    log(`cross-host smoke crashed: ${error?.stack ?? error}`)
    process.exitCode = 1
})
