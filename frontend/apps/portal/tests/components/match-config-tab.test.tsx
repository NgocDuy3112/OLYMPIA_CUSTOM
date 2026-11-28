import { describe, expect, it } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { MatchConfigTab } from "@/components/match-config-tab"
import { renderWithProviders } from "../helpers/render"

const T = "11111111-1111-1111-1111-111111111111"
const M = "22222222-2222-2222-2222-222222222222"
const PATH = `/portal/tournaments/${T}/matches/${M}`
const DETAIL = `GET ${PATH}`
const PATCH = `PATCH ${PATH}`

const detail = (overrides: Record<string, unknown> = {}) => ({
    id: M,
    tournamentId: T,
    stageId: "s1",
    scheduledAt: "2026-12-01T12:30:00.000Z",
    label: "Vòng 1",
    status: "UPCOMING",
    kind: "STANDARD",
    slot: null,
    players: [],
    roundConfigs: {},
    questions: [],
    assemblyRevision: 0,
    assembledAt: null,
    controllerId: null,
    controllerHeartbeatAt: null,
    live: null,
    discord: {
        announcementChannelId: "111111111111111111",
        announcementMessageId: "555555555555555555",
        liveBoardMessageId: null,
        lobbyChannelId: null,
        boothChannelId: null,
    },
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    deletedAt: null,
    assemblyEvents: [],
    ...overrides,
})

function renderTab() {
    return renderWithProviders(<MatchConfigTab tournamentId={T} matchId={M} />, {
        routes: { [DETAIL]: { body: detail() }, [PATCH]: { body: detail() } },
    })
}

describe("MatchConfigTab", () => {
    it("loads the stored schedule and channels into the form", async () => {
        renderTab()

        const announcement = (await screen.findByLabelText("Kênh thông báo")) as HTMLInputElement
        expect(announcement.value).toBe("111111111111111111")
        expect((screen.getByLabelText("Kênh sảnh chờ") as HTMLInputElement).value).toBe("")
        expect(screen.getByLabelText("Ngày giờ diễn ra trận")).toBeTruthy()
    })

    it("refuses a channel id that is not a snowflake without calling the API", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderTab()

        const announcement = await screen.findByLabelText("Kênh thông báo")
        await user.clear(announcement)
        await user.type(announcement, "not-a-snowflake")
        await user.click(screen.getByRole("button", { name: "Lưu cấu hình" }))

        expect(await screen.findByText(/ID Discord phải là 15-30 chữ số/)).toBeTruthy()

        const writes = fetchMock!.mock.calls.filter(
            ([url, init]) => String(url) === PATH && (init as RequestInit | undefined)?.method === "PATCH"
        )
        expect(writes).toHaveLength(0)
    })

    it("saves the schedule as UTC ISO and the channels as a partial discord object", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderTab()

        const lobby = await screen.findByLabelText("Kênh sảnh chờ")
        await user.type(lobby, "333333333333333333")
        await user.click(screen.getByRole("button", { name: "Lưu cấu hình" }))

        await waitFor(() => {
            const writes = fetchMock!.mock.calls.filter(
                ([url, init]) => String(url) === PATH && (init as RequestInit | undefined)?.method === "PATCH"
            )
            expect(writes).toHaveLength(1)
        })

        const call = fetchMock!.mock.calls.find(
            ([url, init]) => String(url) === PATH && (init as RequestInit | undefined)?.method === "PATCH"
        )
        const body = JSON.parse(String(call?.[1]?.body))
        expect(body.discord).toEqual({
            announcementChannelId: "111111111111111111",
            lobbyChannelId: "333333333333333333",
            boothChannelId: null,
        })
        expect(body.scheduledAt.endsWith("Z")).toBe(true)
        expect(Number.isNaN(Date.parse(body.scheduledAt))).toBe(false)
    })

    it("locks the form once the match is no longer upcoming", async () => {
        renderWithProviders(<MatchConfigTab tournamentId={T} matchId={M} />, {
            routes: { [DETAIL]: { body: detail({ status: "LIVE" }) } },
        })

        const announcement = (await screen.findByLabelText("Kênh thông báo")) as HTMLInputElement
        expect(announcement.disabled).toBe(true)
        expect((screen.getByRole("button", { name: "Lưu cấu hình" }) as HTMLButtonElement).disabled).toBe(true)
    })
})
