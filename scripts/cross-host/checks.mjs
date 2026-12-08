/**
 * What every host has to satisfy, whoever is serving it. The local harness and the live run
 * go through this same function, so a green local run means something; the negative control
 * sends failures to a silent sink and asks afterwards whether it noticed.
 */

import { manifest } from "./manifest.mjs"
import { isHtml, isJson, probe, snippet } from "./probe.mjs"
import { fail as reportFail, log, pass as reportPass } from "./report.mjs"

const SPA_SHELL = "the edge proxy has no rule"

export async function checkHost(host, base, sink = { pass: reportPass, fail: reportFail }) {
    const { pass, fail } = sink
    const config = manifest.hosts[host]
    log(`${host}  ${base}`)

    // A forwarded prefix must reach the API. This is the check that would have caught the
    // LED: on gameplay `/spectate` reached the SPA and came back as HTML with HTTP 200.
    for (const prefix of config.forward) {
        const spec = manifest.probes[prefix]
        if (!spec) {
            pass(`${prefix} forwarded`, "no route behind it yet — nothing to probe")
            continue
        }
        let response
        try {
            response = await probe(base + spec.path)
        } catch (error) {
            fail(`${prefix} forwarded`, `${spec.path} unreachable: ${error.message}`)
            continue
        }
        if (isHtml(response)) {
            fail(`${prefix} forwarded`, `${spec.path} answered the SPA shell (${snippet(response)}) — ${SPA_SHELL} for ${prefix} on ${host}`)
            continue
        }
        if (spec.expect === "json") {
            if (isJson(response)) pass(`${prefix} forwarded`, snippet(response))
            else fail(`${prefix} forwarded`, `${spec.path} answered ${snippet(response)}, expected JSON`)
            continue
        }
        // redirect-or-json: the sign-in door. A 3xx proves the backend answered.
        if (response.status >= 300 && response.status < 400) pass(`${prefix} forwarded`, `${response.status} → ${response.location}`)
        else if (isJson(response)) pass(`${prefix} forwarded`, snippet(response))
        else fail(`${prefix} forwarded`, `${spec.path} answered ${snippet(response)}`)
    }

    // The feed's socket: the other half of the LED bug. An upgrade that lands on the static
    // app comes back as a 200 HTML page the browser never opens.
    try {
        const stream = await probe(base + manifest.live.stream, { upgrade: true })
        if (isHtml(stream)) {
            fail(
                "led socket reaches the api",
                `${manifest.live.stream} answered the SPA shell (${snippet(stream)}) — /api is not forwarded on ${host}`
            )
        } else {
            pass("led socket reaches the api", snippet(stream))
        }
    } catch (error) {
        fail("led socket reaches the api", `unreachable: ${error.message}`)
    }

    // And the SPA still has to answer its own routes: a proxy that forwards everything is
    // as broken as one that forwards nothing.
    try {
        const route = await probe(base + manifest.live.route)
        if (isHtml(route) && route.status === 200) pass("spa route still serves the app", snippet(route))
        else fail("spa route still serves the app", `${manifest.live.route} answered ${snippet(route)}, expected HTML`)
    } catch (error) {
        fail("spa route still serves the app", `unreachable: ${error.message}`)
    }
}
