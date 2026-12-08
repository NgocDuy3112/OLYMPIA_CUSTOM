/**
 * One request, reduced to the only question a check can answer: did the API answer, or did
 * the static app? The API answers JSON, a redirect, a hub's plain-text refusal — never HTML.
 * The SPA answers `index.html` with HTTP 200, which is exactly what made the LED look like it
 * had an empty view instead of a broken proxy.
 */

import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"

export const isHtml = (response) => response.contentType.includes("text/html")
export const isJson = (response) => response.contentType.includes("application/json")

export function snippet(response) {
    const text = response.body.replace(/\s+/g, " ").trim().slice(0, 60)
    return `${response.status} ${response.contentType || "(no content-type)"}${text ? ` · ${text}` : ""}`
}

/**
 * Probes the path the way a browser would, upgrade included: a server that does not forward
 * the path answers with the SPA shell, one that does answers 400 "Connection ID required",
 * 401, or 101 — the three shapes that prove nothing static touched the request.
 */
export function probe(url, { upgrade = false } = {}) {
    const target = new URL(url)
    const send = target.protocol === "https:" ? httpsRequest : httpRequest
    const headers = upgrade
        ? {
              Connection: "Upgrade",
              Upgrade: "websocket",
              "Sec-WebSocket-Version": "13",
              "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
          }
        : {}
    return new Promise((resolve, reject) => {
        const req = send(
            {
                protocol: target.protocol,
                hostname: target.hostname,
                port: target.port || (target.protocol === "https:" ? 443 : 80),
                path: `${target.pathname}${target.search}`,
                method: "GET",
                headers,
                // A fresh socket per probe: a pooled one left over from the upgrade probe is
                // half-closed by the server and reads as "socket hang up" on the next check.
                agent: false,
                timeout: 15_000,
            },
            (res) => {
                let body = ""
                res.setEncoding("utf8")
                res.on("data", (chunk) => {
                    if (body.length < 4096) body += chunk
                })
                res.on("end", () =>
                    resolve({
                        status: res.statusCode ?? 0,
                        contentType: String(res.headers["content-type"] ?? ""),
                        location: res.headers.location,
                        body,
                    })
                )
            }
        )
        // A hub that accepts the upgrade answers 101 and hands over the socket. Nothing is
        // coming down it that a check can read, so close it — otherwise the promise never
        // settles, and a process with no open handles exits 0 with no verdict at all.
        req.on("upgrade", (res, socket) => {
            socket.destroy()
            resolve({ status: res.statusCode ?? 0, contentType: "(websocket)", location: undefined, body: "" })
        })
        req.on("timeout", () => req.destroy(new Error("timed out after 15s")))
        req.on("error", reject)
        req.end()
    })
}
