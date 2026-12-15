import { afterEach, describe, expect, it, vi } from "vitest"
import { screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"

import { PreflightPage } from "@/pages/PreflightPage"
import { renderWithProviders } from "../helpers/render"

afterEach(() => {
    vi.unstubAllGlobals()
})

const report = (ok: boolean) => ({
    ok,
    at: "2026-11-26T12:00:00.000Z",
    checks: [
        { key: "database", ok: true, required: true, detail: "connected" },
        { key: "storage", ok: true, required: true, detail: "bucket reachable" },
        { key: "livekit", ok: true, required: true, detail: "1 participant(s) in the room" },
        { key: "questions", ok, required: true, detail: ok ? "8 assembled" : "0 assembled" },
        { key: "seats", ok: false, required: false, detail: "1/2 seat(s) joined" },
    ],
    seats: [
        {
            userId: "u1",
            name: "An",
            connected: true,
            camera: true,
            mic: true,
            discordLinked: true,
            voiceReportedOn: true,
            lastEventAt: "2026-11-26T11:59:00.000Z",
        },
        {
            userId: "u2",
            name: "Bình",
            connected: false,
            camera: false,
            mic: false,
            discordLinked: false,
            voiceReportedOn: false,
            lastEventAt: null,
        },
    ],
})

function renderPage(body: unknown) {
    return renderWithProviders(
        <MemoryRouter initialEntries={["/tournaments/t1/matches/m1/preflight"]}>
            <Routes>
                <Route
                    path="/tournaments/:tournamentId/matches/:matchId/preflight"
                    element={<PreflightPage />}
                />
            </Routes>
        </MemoryRouter>,
        {
            routes: {
                "GET /portal/tournaments/t1/matches/m1/preflight": { body },
            },
        },
    )
}

describe("PreflightPage", () => {
    it("shows the dependency checks and every seat from the report", async () => {
        renderPage(report(true))

        expect(await screen.findByText("Cơ sở dữ liệu")).toBeInTheDocument()
        expect(screen.getByText("LiveKit")).toBeInTheDocument()
        expect(screen.getByText(/Sẵn sàng lên sóng/)).toBeInTheDocument()
        expect(screen.getByText("An")).toBeInTheDocument()
        expect(screen.getByText("Bình")).toBeInTheDocument()
        expect(screen.getAllByLabelText("đạt").length).toBeGreaterThan(0)
    })

    it("says what is still missing when a required check fails", async () => {
        renderPage(report(false))

        expect(await screen.findByText(/Còn thiếu điều kiện bắt buộc/)).toBeInTheDocument()
        expect(screen.getByText("0 assembled")).toBeInTheDocument()
    })
})
