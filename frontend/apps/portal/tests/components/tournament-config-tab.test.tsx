import { describe, expect, it } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { TournamentConfigTab } from "@/components/tournament-config-tab"
import { renderWithProviders } from "../helpers/render"

const T = "11111111-1111-1111-1111-111111111111"
const PATCH = `PATCH /portal/tournaments/${T}`

const season = (overrides: Record<string, unknown> = {}) => ({
    id: T,
    name: "2026 Tournament",
    slug: "2026-tournament",
    visibility: "PUBLIC",
    ownerId: "u1",
    current: false,
    stages: [],
    rounds: [],
    format: { competitorsPerMatch: 4 },
    discordGuildId: null as string | null,
    closedAt: null,
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    roundRules: null,
    places: 0,
    ...overrides,
})

function renderTab(overrides: Record<string, unknown> = {}) {
    return renderWithProviders(
        <TournamentConfigTab tournamentId={T} tournament={season(overrides) as never} />,
        { routes: { [PATCH]: { body: season({ discordGuildId: "1497208408636391526" }) } } }
    )
}

describe("TournamentConfigTab", () => {
    it("loads the stored guild into the form", async () => {
        renderTab({ discordGuildId: "1497208408636391526" })

        const input = (await screen.findByLabelText("ID server Discord (Guild ID)")) as HTMLInputElement
        expect(input.value).toBe("1497208408636391526")
    })

    it("refuses a guild id that is not a snowflake without calling the API", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderTab()

        const input = await screen.findByLabelText("ID server Discord (Guild ID)")
        await user.type(input, "not-a-snowflake")
        await user.click(screen.getByRole("button", { name: "Lưu cấu hình" }))

        expect(await screen.findByText(/ID Discord phải là 15-30 chữ số/)).toBeTruthy()
        expect(
            fetchMock!.mock.calls.filter(
                ([url, init]) =>
                    String(url) === `/portal/tournaments/${T}` &&
                    (init as RequestInit | undefined)?.method === "PATCH"
            )
        ).toHaveLength(0)
    })

    it("saves a valid guild as discordGuildId", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderTab()

        const input = await screen.findByLabelText("ID server Discord (Guild ID)")
        await user.type(input, "1497208408636391526")
        await user.click(screen.getByRole("button", { name: "Lưu cấu hình" }))

        await waitFor(() => {
            const writes = fetchMock!.mock.calls.filter(
                ([url, init]) =>
                    String(url) === `/portal/tournaments/${T}` &&
                    (init as RequestInit | undefined)?.method === "PATCH"
            )
            expect(writes).toHaveLength(1)
        })

        const call = fetchMock!.mock.calls.find(
            ([url, init]) =>
                String(url) === `/portal/tournaments/${T}` &&
                (init as RequestInit | undefined)?.method === "PATCH"
        )
        expect(JSON.parse(String(call?.[1]?.body))).toEqual({
            discordGuildId: "1497208408636391526",
        })
        expect(await screen.findByText(/Đã lưu cấu hình Discord/)).toBeTruthy()
    })

    it("clears the guild by sending null when the field is emptied", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderTab({ discordGuildId: "1497208408636391526" })

        const input = await screen.findByLabelText("ID server Discord (Guild ID)")
        await user.clear(input)
        await user.click(screen.getByRole("button", { name: "Lưu cấu hình" }))

        await waitFor(() => {
            const writes = fetchMock!.mock.calls.filter(
                ([url, init]) =>
                    String(url) === `/portal/tournaments/${T}` &&
                    (init as RequestInit | undefined)?.method === "PATCH"
            )
            expect(writes).toHaveLength(1)
        })

        const call = fetchMock!.mock.calls.find(
            ([url, init]) =>
                String(url) === `/portal/tournaments/${T}` &&
                (init as RequestInit | undefined)?.method === "PATCH"
        )
        expect(JSON.parse(String(call?.[1]?.body))).toEqual({ discordGuildId: null })
    })
})
