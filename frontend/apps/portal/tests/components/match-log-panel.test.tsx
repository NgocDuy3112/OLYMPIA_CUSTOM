import { act, screen, waitFor } from "@testing-library/react"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

import { MatchLogPanel } from "@/components/stage/match-log-panel"
import { ACTION_LABELS } from "@/components/stage/action-labels"
import { emitMatchLog } from "@shared/http/match-log"
import type { MatchLogItem } from "@shared/wire/match-log"
import { renderWithProviders } from "../helpers/render"

const MATCH = "m1"
const ROUTE = `GET /portal/matches/${MATCH}/audit-log?limit=50`

/** A raw user id in details must never reach the screen — the backend resolves
 *  names and the panel renders none of the details anyway. */
const RAW_ID = "7f1d4f1e-0000-4000-8000-000000000042"

const judged: MatchLogItem = {
    id: "audit:a1",
    source: "audit",
    action: "answer_judged",
    at: "2026-11-26T12:00:03.000Z",
    actorName: "Nguyễn Văn A",
    targetName: "Trần Thị B",
    questionRef: null,
    details: { roundId: "khoi-dong", playerId: RAW_ID, correct: true },
}

const buzz: MatchLogItem = {
    id: "event:e1",
    source: "match_event",
    action: "BUZZ",
    at: "2026-11-26T12:00:02.000Z",
    actorName: "Trần Thị B",
    targetName: null,
    questionRef: { roundId: "khoi-dong", order: 2, text: "Thủ đô của Australia là gì?" },
    details: { kind: "BUZZ", buzzMs: 120, won: true },
}

const page = (items: MatchLogItem[]) => ({ items, hasMore: false })

afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

function renderPanel(items: MatchLogItem[]) {
    return renderWithProviders(<MatchLogPanel matchId={MATCH} />, {
        routes: { [ROUTE]: { body: page(items) } },
    })
}

describe("MatchLogPanel", () => {
    it("shows Vietnamese names and labels, and never a raw id", async () => {
        renderPanel([judged, buzz])
        await screen.findByText(/Chấm đáp án/)
        const panel = screen.getByRole("region", { name: "Nhật ký trận đấu" })

        expect(panel).toHaveTextContent("Nguyễn Văn A")
        expect(panel).toHaveTextContent("Chấm đáp án")
        expect(panel).toHaveTextContent("(Trần Thị B)")
        expect(panel).toHaveTextContent("Bấm chuông")
        expect(panel).toHaveTextContent("Câu 2: Thủ đô của Australia là gì?")
        expect(panel.textContent).not.toContain(RAW_ID)
    })

    it("falls back to the raw action when the label is unknown", async () => {
        renderPanel([{ ...judged, id: "audit:a2", action: "mystery_action", targetName: null }])
        await screen.findByText(/mystery_action/)
        const panel = screen.getByRole("region", { name: "Nhật ký trận đấu" })

        expect(panel).toHaveTextContent("Nguyễn Văn A — mystery_action")
    })

    it("shows a draft under the player it belongs to", async () => {
        renderPanel([
            {
                ...judged,
                id: "audit:a3",
                action: "answer_drafted",
                actorName: null,
                targetName: "Trần Thị B",
            },
        ])
        await screen.findByText(/Gửi đáp án/)
        const panel = screen.getByRole("region", { name: "Nhật ký trận đấu" })

        expect(panel).toHaveTextContent("Trần Thị B — Gửi đáp án")
        expect(panel.textContent).not.toContain("(")
    })

    it("prints the draft's answer, its millisecond time and the question number alone", async () => {
        renderPanel([
            {
                ...judged,
                id: "audit:a4",
                action: "answer_drafted",
                at: "2026-11-26T12:00:03.123Z",
                actorName: null,
                targetName: "Trần Thị B",
                questionRef: { roundId: "khoi-dong", order: 3, text: "Thủ đô của Pháp là gì?" },
                details: { roundId: "khoi-dong", answer: "Paris", attempts: 1 },
            },
        ])
        await screen.findByText(/Gửi đáp án/)
        const panel = screen.getByRole("region", { name: "Nhật ký trận đấu" })

        expect(panel).toHaveTextContent("Trần Thị B — Gửi đáp án: Paris")
        expect(panel).toHaveTextContent("· Câu 3")
        expect(panel.textContent).not.toContain("Thủ đô của Pháp")
        // The millisecond tail survives any timezone — offsets are whole minutes.
        expect(panel.textContent).toMatch(/\d{2}:\d{2}:\d{2}\.123/)
    })

    it("prepends streamed entries and never duplicates an id", async () => {
        renderPanel([judged])
        await screen.findByText(/Chấm đáp án/)

        await act(async () => {
            emitMatchLog(buzz)
            emitMatchLog(buzz)
        })

        await waitFor(() => {
            expect(screen.getAllByRole("listitem")).toHaveLength(2)
        })
        const rows = screen.getAllByRole("listitem")
        // newest first
        expect(rows[0]).toHaveTextContent("Bấm chuông")
        expect(rows[1]).toHaveTextContent("Chấm đáp án")
    })

    it("shows the empty state when the match has no log yet", async () => {
        renderPanel([])
        expect(await screen.findByText("Chưa có nhật ký nào trong trận này.")).toBeInTheDocument()
    })

    it("reads a refused request in one short line", async () => {
        for (const [status, text] of [
            [403, "Không có quyền xem nhật ký"],
            [409, "Không có quyền xem nhật ký"],
            [404, "Không tìm thấy trận đấu"],
        ] as const) {
            const view = renderWithProviders(<MatchLogPanel matchId={MATCH} />, {
                routes: { [ROUTE]: { status, body: { message: "refused" } } },
            })
            expect(await screen.findByText(text)).toBeInTheDocument()
            view.unmount()
        }
    })

    it("renders a long log inside a scrolling column that cannot overflow the stage", async () => {
        const many = Array.from({ length: 50 }, (_, index) => ({
            ...buzz,
            id: `event:e${index}`,
            action: index % 2 === 0 ? "BUZZ" : "mystery_action",
        }))
        renderPanel(many)

        expect(await screen.findAllByRole("listitem")).toHaveLength(50)
        const list = screen.getByRole("list")
        expect(list.className).toContain("min-h-0")
        expect(list.className).toContain("overflow-y-auto")
    })

    it("has a Vietnamese label for every action name the backend can write", () => {
        // The backend reflection test forces every LiveAction kind through
        // Describe — this reads those action names straight from that switch so
        // the two sides cannot drift: a new backend action without a label
        // fails here instead of falling back to its raw name on screen.
        const names = backendActionNames()
        expect(names.length).toBeGreaterThan(30)
        for (const name of names) {
            expect(ACTION_LABELS[name], `thiếu nhãn cho action "${name}"`).toBeDefined()
        }
    })

    it("has a label for the match audits the routes write, which no LiveAction switch lists", () => {
        // The control handover, a saved result, an announcement, an ejected seat: routes
        // write these straight to the audit trail with a match id, so they land in this
        // panel without ever passing through Describe.
        const names = routeAuditActionNames()
        expect(names).toContain("match_control_taken")
        for (const name of names) {
            expect(ACTION_LABELS[name], `thiếu nhãn cho action "${name}"`).toBeDefined()
        }
    })
})

/** The files that write a match-scoped audit row outside the LiveAction switch. */
const ROUTE_AUDIT_SOURCES = [
    "backend/AOC.Api/Modules/Live/LiveRoutes.cs",
    "backend/AOC.Api/Modules/Matches/MatchRoutes.cs",
    "backend/AOC.Api/Modules/Matches/MatchScoringRoutes.cs",
]

function sourceOf(relative: string): string {
    let dir = process.cwd()
    for (let up = 0; up < 6; up++) {
        const candidate = path.resolve(dir, relative)
        if (existsSync(candidate)) return readFileSync(candidate, "utf8")
        dir = path.dirname(dir)
    }
    throw new Error(`${relative} not found above ${process.cwd()}`)
}

function backendActionNames(): string[] {
    const source = sourceOf("backend/AOC.Api/Modules/Live/Actions/LiveAction.cs")
    return [...source.matchAll(/\("([a-z][a-z0-9_]*)",/g)].map((match) => match[1])
}

function routeAuditActionNames(): string[] {
    const names: string[] = []
    for (const relative of ROUTE_AUDIT_SOURCES) {
        // AuditAsync(http, target, "action", details) — the action is the first literal
        // after the call opens. Only a row that carries a match id lands in this panel: a
        // delete writes its audit against no match, because the row it described is gone.
        for (const call of sourceOf(relative).split("AuditAsync(").slice(1)) {
            if (!call.slice(0, 240).includes("AuditTarget.Match(")) continue
            const found = call.match(/"([a-z][a-z0-9_]*)"/)
            if (found) names.push(found[1])
        }
    }
    return names
}
