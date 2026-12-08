/**
 * The verdict: one place that decides what a check prints, what it remembers, and what the
 * process exits with. A smoke test that can exit 0 without a verdict is worse than no smoke
 * test, so "exited before finishing" is a failure too.
 */

const failures = []
let finished = false

export const log = (line = "") => process.stdout.write(`${line}\n`)

export const pass = (label, detail = "") => log(`  ok   ${label}${detail ? ` — ${detail}` : ""}`)

export const fail = (label, detail) => {
    failures.push(`${label}: ${detail}`)
    log(`  FAIL ${label} — ${detail}`)
}

/** A silent sink, for the negative control: it asks "would this have failed?", quietly. */
export const collector = () => {
    const caught = []
    return {
        caught,
        sink: { pass: () => {}, fail: (label, detail) => caught.push(`${label}: ${detail}`) },
    }
}

export function finish() {
    finished = true
    log("")
    if (failures.length === 0) {
        log("cross-host smoke: green")
        return
    }
    log(`cross-host smoke: ${failures.length} failure(s)`)
    for (const failure of failures) log(`  - ${failure}`)
    process.exitCode = failures.length
}

// A probe that never comes back empties the event loop and Node exits 0 — a silent green.
process.on("beforeExit", () => {
    if (finished) return
    process.stdout.write("cross-host smoke: exited before finishing — a probe never came back\n")
    process.exitCode = 1
})
