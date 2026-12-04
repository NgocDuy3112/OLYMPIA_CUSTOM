import { describe, expect, it } from "vitest"
import { screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { AudiencePage } from "@/pages/AudiencePage"
import { renderWithProviders } from "../helpers/render"

const AUDIENCE = "GET /portal/tournaments/t1/matches/m1/live/audience"

const waitingView = {
    matchId: "m1",
    roundId: "khoi-dong",
    version: 3,
    stage: "pending",
    open: [],
    table: [],
    hintAnswers: {},
    keywordDeadlineAt: null,
    keywordLength: 0,
    keywordKind: "letters",
    roundEnded: false,
}

describe("AudiencePage — the LED view for a watching operator", () => {
    it("renders the audience screen from the staff endpoint", async () => {
        renderWithProviders(
            <MemoryRouter initialEntries={["/tournaments/t1/matches/m1/audience"]}>
                <Routes>
                    <Route
                        path="/tournaments/:tournamentId/matches/:matchId/audience"
                        element={<AudiencePage />}
                    />
                </Routes>
            </MemoryRouter>,
            { routes: { [AUDIENCE]: { body: waitingView } } }
        )

        expect(await screen.findByText("Chờ lên sân khấu")).toBeInTheDocument()
    })

    it("says there is no screen yet instead of showing a blank stage", async () => {
        renderWithProviders(
            <MemoryRouter initialEntries={["/tournaments/t1/matches/m1/audience"]}>
                <Routes>
                    <Route
                        path="/tournaments/:tournamentId/matches/:matchId/audience"
                        element={<AudiencePage />}
                    />
                </Routes>
            </MemoryRouter>,
            { routes: { [AUDIENCE]: { status: 404, body: { message: "no live round" } } } }
        )

        expect(await screen.findByText("Chưa có màn hình")).toBeInTheDocument()
    })
})
