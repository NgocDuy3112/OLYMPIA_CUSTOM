/**
 * The host shape, built locally: a proxy generated from `deploy/hosts.json` alone, in front of
 * a stub API and the four app servers. This is what makes the checks themselves testable —
 * a proxy that forgets a prefix has to fail here, or the live run proves nothing.
 */

import { createServer, request as httpRequest } from "node:http"
import { connect } from "node:net"
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"
import { APPS, FRONTEND, HOSTS, covers, manifest } from "./manifest.mjs"

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".png": "image/png",
}

function listen(server, port) {
    return new Promise((resolve, reject) => {
        server.once("error", reject)
        server.listen(port, "127.0.0.1", () => resolve({ server, port, url: `http://127.0.0.1:${port}` }))
    })
}

/**
 * The API the checks talk to, in the four shapes that prove "this reached the API": JSON when
 * it answers, JSON when it refuses, a redirect for the sign-in door, and the hub's plain-text
 * refusal to an upgrade carrying no connection id.
 */
function stubApi(port) {
    const server = createServer((req, res) => {
        const url = req.url ?? "/"
        if (url.startsWith("/api/tournaments")) {
            res.writeHead(200, { "content-type": "application/json; charset=utf-8" })
            res.end('{"tournaments":[]}')
            return
        }
        if (url.startsWith("/portal/")) {
            res.writeHead(401, { "content-type": "application/json; charset=utf-8" })
            res.end('{"statusCode":401,"error":"Unauthorized","message":"Missing session cookie"}')
            return
        }
        if (url.startsWith("/auth/google")) {
            res.writeHead(302, { location: "/login?notice=google-off" })
            res.end()
            return
        }
        if (url.startsWith("/api/spectate/")) {
            res.writeHead(404, { "content-type": "application/json; charset=utf-8" })
            res.end('{"statusCode":404,"error":"Not Found","message":"no live round"}')
            return
        }
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" })
        res.end("not found")
    })
    server.on("upgrade", (req, socket) => {
        // The same bytes production returns for a routed hub path with no handshake.
        const refusal = "Connection ID required"
        socket.end(
            `HTTP/1.1 400 Bad Request\r\nContent-Type: text/plain\r\nContent-Length: ${Buffer.byteLength(refusal)}\r\n\r\n${refusal}`
        )
    })
    return listen(server, port)
}

/** The static app: Caddy's `try_files {path} /index.html`, which is what the images run. */
function stubApp(app, port) {
    const dist = path.join(FRONTEND, "apps", app, "dist")
    const index = existsSync(path.join(dist, "index.html"))
        ? readFileSync(path.join(dist, "index.html"))
        : Buffer.from(`<!doctype html><html><body><div id="root"></div><!-- ${app} --></body></html>`)
    const server = createServer((req, res) => {
        const file = path.join(dist, decodeURIComponent((req.url ?? "/").split("?")[0]))
        const servable = file.startsWith(dist) && existsSync(file) && statSync(file).isFile() && path.extname(file) !== ".html"
        if (servable) {
            res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" })
            res.end(readFileSync(file))
            return
        }
        res.writeHead(200, { "content-type": MIME[".html"] })
        res.end(index)
    })
    return listen(server, port)
}

/** The edge proxy, built from deploy/hosts.json and nothing else. `drop` breaks it on purpose. */
function edgeFor(host, ports, { drop = [] } = {}) {
    const config = manifest.hosts[host]
    const forwarded = config.forward.filter((prefix) => !drop.includes(prefix))
    const server = createServer((req, res) => {
        const url = req.url ?? "/"
        const forward = httpRequest(
            {
                hostname: "127.0.0.1",
                port: covers(forwarded, url) ? ports.api : ports.app(config.app),
                path: url,
                method: req.method,
                headers: req.headers,
            },
            (upstream) => {
                res.writeHead(upstream.statusCode ?? 502, upstream.headers)
                upstream.pipe(res)
            }
        )
        forward.on("error", () => {
            res.writeHead(502, { "content-type": "text/plain" })
            res.end("bad gateway")
        })
        req.pipe(forward)
    })
    server.on("upgrade", (req, socket, head) => {
        const url = req.url ?? "/"
        if (!covers(forwarded, url)) {
            socket.end("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")
            return
        }
        // Raw pass-through: a hub upgrade has to reach the API byte for byte.
        const upstream = connect(ports.api, "127.0.0.1", () => {
            const lines = [`${req.method} ${url} HTTP/1.1`, `host: ${req.headers.host ?? host}`]
            for (const [name, raw] of Object.entries(req.headers)) {
                if (Array.isArray(raw)) for (const one of raw) lines.push(`${name}: ${one}`)
                else if (raw !== undefined) lines.push(`${name}: ${raw}`)
            }
            upstream.write(`${lines.join("\r\n")}\r\n\r\n`)
            if (head.length > 0) upstream.write(head)
            upstream.pipe(socket)
            socket.pipe(upstream)
        })
        upstream.on("error", () => socket.destroy())
    })
    return listen(server, ports.edge(host))
}

export async function localBases({ drop } = {}) {
    const ports = {
        api: 9190,
        app: (app) => 9191 + APPS.indexOf(app),
        edge: (host) => 9201 + APPS.indexOf(manifest.hosts[host].app),
    }
    const started = [await stubApi(ports.api)]
    for (const app of APPS) started.push(await stubApp(app, ports.app(app)))
    const bases = {}
    for (const host of HOSTS) {
        const edge = await edgeFor(host, ports, { drop: drop?.[host] ?? [] })
        started.push(edge)
        bases[host] = edge.url
    }
    return { bases, stop: () => started.forEach(({ server }) => server.close()) }
}
