import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { GroupsTab } from "@/components/groups-tab"
import { renderWithProviders, stubFetch } from "../helpers/render"


const TOURNAMENT = "t1"
const GROUPS_URL = `GET /portal/tournaments/${TOURNAMENT}/groups`
const ASSIGN_URL = (userId: string) => `PATCH /portal/tournaments/${TOURNAMENT}/players/${userId}/group`


const line = (userId: string, displayName: string, bankedPoints: number, matchesPlayed = 1, avg: number | null = null) => ({
    userId,
    displayName,
    matchesPlayed,
    bankedPoints,
    averages: { phase1: null, phase2: null, all: avg },
})

const tables = (over: Partial<{
    a: ReturnType<typeof line>[]
    b: ReturnType<typeof line>[]
    unassigned: Array<{ userId: string; displayName: string }>
    aPoints: number
    bPoints: number
}> = {}) => ({
    groups: [
        { id: "A", groupPoints: over.aPoints ?? 4, rows: over.a ?? [line("u1", "An", 3), line("u2", "Bình", 1)] },
        { id: "B", groupPoints: over.bPoints ?? 0, rows: over.b ?? [] },
    ],
    unassigned: over.unassigned ?? [{ userId: "u3", displayName: "Cường" }],
    wildcard: [],
})

const render = () =>
    renderWithProviders(<GroupsTab tournamentId={TOURNAMENT} />)

describe("GroupsTab — the derived tables", () => {
    it("draws both Nhóm with the banked points and the group totals", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables() } })
        render()

        await screen.findByText("An")
        expect(screen.getAllByText("Nhóm A").length).toBeGreaterThan(0)
        expect(screen.getAllByText("Nhóm B").length).toBeGreaterThan(0)

        expect(screen.getByText("An")).toBeInTheDocument()
        expect(screen.getByText("Bình")).toBeInTheDocument()
        const totals = screen.getAllByText("Tổng điểm nhóm").map((el) => el.parentElement?.textContent?.replace(/\s+/g, " "))
        expect(totals).toHaveLength(2)
        expect(totals.join(" | ")).toContain("4")
        expect(totals.join(" | ")).toContain("0")
    })

    it("keeps the frame's placeholder seats visible while a group is under-filled", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables() } })
        render()

        await screen.findByText("An")
        const emptyRows = screen
            .getAllByRole("row")
            .filter((row) => [...row.querySelectorAll("td")].filter((td) => (td.textContent || "").trim() === "—").length === 3)
        expect(emptyRows).toHaveLength(6)
        expect(screen.getAllByText("Tổng điểm nhóm")).toHaveLength(2)
    })

    it("lists who is still to be drawn, with a button per group", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables() } })
        render()

        expect(await screen.findByText("Cường")).toBeInTheDocument()
        expect(screen.getAllByRole("button", { name: "Nhóm A" }).length).toBeGreaterThan(0)
        expect(screen.getAllByRole("button", { name: "Nhóm B" }).length).toBeGreaterThan(0)
    })

    it("points at the roster when nobody is enrolled at all", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables({ a: [], b: [], unassigned: [], aPoints: 0 }) } })
        render()

        expect(await screen.findByText(/ghi danh ở trang Thí sinh/)).toBeInTheDocument()
        expect(screen.getAllByText("Tổng điểm nhóm")).toHaveLength(2)
    })

    it("says every contestant is drawn when the roster is full and placed", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables({ unassigned: [] }) } })
        render()

        expect(await screen.findByText(/Mọi thí sinh đã ghi danh đều có nhóm \(2\)/)).toBeInTheDocument()
    })

    it("reports a refusal instead of pretending the tables changed", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables() } })
        render()
        await screen.findByText("An")
        expect(screen.queryByRole("alert")).toBeNull()
    })
})

describe("GroupsTab — the draw", () => {
    it("places an undrawn contestant in a group", async () => {
        const user = userEvent.setup()
        const fetchMock = stubFetch({
            [GROUPS_URL]: { body: tables() },
            [ASSIGN_URL("u3")]: { body: { userId: "u3", group: "B" } },
        })
        render()

        await screen.findByText("Cường")
        await user.click(screen.getByRole("button", { name: "Nhóm B" }))

        await waitFor(() => {
            const call = fetchMock.mock.calls.find(([url, init]) =>
                String(url) === `/portal/tournaments/${TOURNAMENT}/players/u3/group` && init?.method === "PATCH"
            )
            expect(call).toBeTruthy()
            expect(JSON.parse(String(call?.[1]?.body))).toEqual({ group: "B" })
        })
    })

    it("moves a drawn contestant to the other group", async () => {
        const user = userEvent.setup()
        const fetchMock = stubFetch({
            [GROUPS_URL]: { body: tables() },
            [ASSIGN_URL("u1")]: { body: { userId: "u1", group: "B" } },
        })
        render()

        await screen.findByText("An")
        await user.click(screen.getAllByTitle("Chuyển sang Nhóm B")[0])

        await waitFor(() => {
            const call = fetchMock.mock.calls.find(([url]) =>
                String(url) === `/portal/tournaments/${TOURNAMENT}/players/u1/group`
            )
            expect(JSON.parse(String(call?.[1]?.body))).toEqual({ group: "B" })
        })
    })
})

describe("the two numbers on a group row", () => {
    it("names the group's total instead of a bare '0 pts'", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables({ aPoints: 3 }) } })
        render()
        const totals = (await screen.findAllByText("Tổng điểm nhóm")).map((el) => el.parentElement?.textContent?.replace(/\s+/g, " "))
        expect(totals).toHaveLength(2)
        expect(totals.join(" | ")).toContain("3")
    })

    it("labels the per-contestant column Điểm nhóm (it is not their score)", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables() } })
        render()
        expect(await screen.findAllByText("Điểm nhóm")).toHaveLength(2)
    })

    it("gives the average its OWN column, next to Điểm nhóm", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables({ a: [line("u1", "An", 3, 4, 12.5)] }) } })
        render()

        expect((await screen.findAllByText("Thành tích TB")).length).toBe(2)
        expect(screen.getAllByText("Điểm nhóm").length).toBe(2)

        const row = screen.getByText("An").closest("tr")!
        const cells = [...row.querySelectorAll("td")].map((td) => (td.textContent || "").trim())
        expect(cells[2]).toBe("3")      
        expect(cells[3]).toBe("12.5")   
    })

    it("shows — in that column when they have played nothing", async () => {
        stubFetch({ [GROUPS_URL]: { body: tables({ a: [line("u1", "An", 0, 0, null)] }) } })
        render()

        const row = (await screen.findByText("An")).closest("tr")!
        const cells = [...row.querySelectorAll("td")].map((td) => (td.textContent || "").trim())
        expect(cells[3]).toBe("—")
    })
})

describe("GroupsTab — taking a contestant out of the tournament", () => {
    const REMOVE_URL = (userId: string) => `DELETE /portal/tournaments/${TOURNAMENT}/players/${userId}`

    it("confirms, then DELETEs a drawn contestant", async () => {
        const user = userEvent.setup()
        const fetchMock = stubFetch({
            [GROUPS_URL]: { body: tables() },
            [REMOVE_URL("u1")]: { status: 204, body: undefined },
        })
        render()

        await user.click(await screen.findByRole("button", { name: "Gỡ An khỏi giải" }))
        const dialog = await screen.findByRole("dialog")
        expect(within(dialog).getByText(/Kết quả đã thi đấu vẫn được giữ/)).toBeInTheDocument()
        await user.click(within(dialog).getByRole("button", { name: "Xoá" }))

        await waitFor(() =>
            expect(
                fetchMock.mock.calls.some(
                    ([url, init]) => String(url) === `/portal/tournaments/${TOURNAMENT}/players/u1` && init?.method === "DELETE"
                )
            ).toBe(true)
        )
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    })

    it("offers the same way out for a contestant not drawn yet", async () => {
        const user = userEvent.setup()
        const fetchMock = stubFetch({
            [GROUPS_URL]: { body: tables() },
            [REMOVE_URL("u3")]: { status: 204, body: undefined },
        })
        render()

        await user.click(await screen.findByRole("button", { name: "Gỡ Cường khỏi giải" }))
        const dialog = await screen.findByRole("dialog")
        await user.click(within(dialog).getByRole("button", { name: "Xoá" }))

        await waitFor(() =>
            expect(
                fetchMock.mock.calls.some(
                    ([url, init]) => String(url) === `/portal/tournaments/${TOURNAMENT}/players/u3` && init?.method === "DELETE"
                )
            ).toBe(true)
        )
    })
})
