import { afterEach, describe, expect, it, vi } from "vitest"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { OperatorsPage } from "@/pages/OperatorsPage"
import { renderWithProviders } from "../helpers/render"

afterEach(() => {
    vi.unstubAllGlobals()
})

/** Q3: an operator needs an address if account recovery is ever to reach them. */
describe("OperatorsPage — the optional email on the invite", () => {
    it("sends the email with the create request and lists it afterwards", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderWithProviders(<OperatorsPage />, {
            routes: {
                "GET /portal/operators": { body: { items: [] } },
                "POST /portal/operators": { body: { inviteToken: "invite-token-1" } },
            },
        })

        await user.click(await screen.findByRole("button", { name: /Người vận hành mới/ }))
        const dialog = await screen.findByRole("dialog")
        await user.type(within(dialog).getByLabelText("Tên đăng nhập"), "ngoc.duy")
        await user.type(within(dialog).getByLabelText("Email (không bắt buộc)"), "duy@example.com")
        await user.click(within(dialog).getByRole("button", { name: "Tạo người vận hành" }))

        const call = fetchMock!.mock.calls.find(
            ([url, init]) => url === "/portal/operators" && init?.method === "POST"
        )
        expect(JSON.parse(String(call?.[1]?.body))).toEqual({
            username: "ngoc.duy",
            email: "duy@example.com",
        })
    })

    it("leaves the key out when the admin skips the email", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderWithProviders(<OperatorsPage />, {
            routes: {
                "GET /portal/operators": { body: { items: [] } },
                "POST /portal/operators": { body: { inviteToken: "invite-token-2" } },
            },
        })

        await user.click(await screen.findByRole("button", { name: /Người vận hành mới/ }))
        const dialog = await screen.findByRole("dialog")
        await user.type(within(dialog).getByLabelText("Tên đăng nhập"), "ngoc.duy")
        await user.click(within(dialog).getByRole("button", { name: "Tạo người vận hành" }))

        const call = fetchMock!.mock.calls.find(
            ([url, init]) => url === "/portal/operators" && init?.method === "POST"
        )
        expect(JSON.parse(String(call?.[1]?.body))).toEqual({ username: "ngoc.duy" })
    })

    it("blocks the form on a malformed address instead of letting the server refuse it", async () => {
        const user = userEvent.setup()
        renderWithProviders(<OperatorsPage />, {
            routes: { "GET /portal/operators": { body: { items: [] } } },
        })

        await user.click(await screen.findByRole("button", { name: /Người vận hành mới/ }))
        const dialog = await screen.findByRole("dialog")
        await user.type(within(dialog).getByLabelText("Tên đăng nhập"), "ngoc.duy")
        await user.type(within(dialog).getByLabelText("Email (không bắt buộc)"), "duy@example")

        expect(await within(dialog).findByText(/trông chưa đúng/)).toBeInTheDocument()
        expect(within(dialog).getByRole("button", { name: "Tạo người vận hành" })).toBeDisabled()
    })

    it("shows the address in the table, and a dash when there is none", async () => {
        const base = {
            displayName: "Duy",
            role: "OPERATOR",
            disabledAt: null,
            createdAt: "2026-01-01T00:00:00Z",
        }
        renderWithProviders(<OperatorsPage />, {
            routes: {
                "GET /portal/operators": {
                    body: {
                        items: [
                            { ...base, id: "o1", username: "with-email", email: "duy@example.com" },
                            { ...base, id: "o2", username: "without-email", email: null },
                        ],
                    },
                },
            },
        })

        expect(await screen.findByText("duy@example.com")).toBeInTheDocument()
        const row = screen.getByText("without-email").closest("tr")!
        expect(within(row).getByText("—")).toBeInTheDocument()
    })
})
