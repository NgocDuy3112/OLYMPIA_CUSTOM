import { afterEach, describe, expect, it, vi } from "vitest"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { OperatorsPage } from "@/pages/OperatorsPage"
import { renderWithProviders } from "../helpers/render"

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("OperatorsPage", () => {
    it("accepts the invite from the dialog instead of printing a curl", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderWithProviders(<OperatorsPage />, {
            routes: {
                "GET /portal/operators": { body: { items: [] } },
                "POST /portal/operators": { body: { inviteToken: "invite-token-1" } },
                "POST /portal/invites/accept": { body: { ok: true } },
            },
        })

        await user.click(await screen.findByRole("button", { name: /Người vận hành mới/ }))
        const dialog = await screen.findByRole("dialog")
        await user.type(within(dialog).getByLabelText("Tên đăng nhập"), "ngoc.duy")
        await user.click(within(dialog).getByRole("button", { name: "Tạo người vận hành" }))

        expect(await within(dialog).findByText("invite-token-1")).toBeInTheDocument()
        expect(within(dialog).queryByText(/curl/)).toBeNull()

        await user.type(within(dialog).getByLabelText("Mật khẩu"), "correct-horse-battery")
        await user.type(within(dialog).getByLabelText("Nhập lại mật khẩu"), "correct-horse-battery")
        await user.click(await within(dialog).findByRole("button", { name: "Nhận lời mời" }))

        const call = fetchMock?.mock.calls.find(
            ([url, init]) => url === "/portal/invites/accept" && init?.method === "POST"
        )
        expect(JSON.parse(String(call?.[1]?.body))).toEqual({
            token: "invite-token-1",
            password: "correct-horse-battery",
        })
        expect(await within(dialog).findByRole("status")).toHaveTextContent(/Đã nhận lời mời/)
    })

    it("blocks the accept until the two passwords match", async () => {
        const user = userEvent.setup()
        renderWithProviders(<OperatorsPage />, {
            routes: {
                "GET /portal/operators": { body: { items: [] } },
                "POST /portal/operators": { body: { inviteToken: "invite-token-1" } },
            },
        })

        await user.click(await screen.findByRole("button", { name: /Người vận hành mới/ }))
        const dialog = await screen.findByRole("dialog")
        await user.type(within(dialog).getByLabelText("Tên đăng nhập"), "ngoc.duy")
        await user.click(within(dialog).getByRole("button", { name: "Tạo người vận hành" }))

        await user.type(await within(dialog).findByLabelText("Mật khẩu"), "correct-horse-battery")
        await user.type(within(dialog).getByLabelText("Nhập lại mật khẩu"), "different")

        expect(within(dialog).getByRole("button", { name: "Nhận lời mời" })).toBeDisabled()
        expect(within(dialog).getByText("Hai mật khẩu chưa giống nhau")).toBeInTheDocument()
    })
})

describe("OperatorsPage — editing and deleting a staff account", () => {
    const OPERATOR = {
        id: "op1",
        username: "ca.dem",
        displayName: "Ca đêm",
        role: "OPERATOR",
        disabledAt: null,
        createdAt: "2026-11-01T00:00:00.000Z",
        email: "night@staff.test",
    }
    const ADMIN = {
        id: "ad1",
        username: "root",
        displayName: "Root",
        role: "ADMIN",
        disabledAt: null,
        createdAt: "2026-10-01T00:00:00.000Z",
        email: null,
    }
    const ME = {
        id: "ad1",
        username: "root",
        displayName: "Root",
        role: "ADMIN",
        emailVerified: true,
        totpEnabled: false,
        avatarUrl: null,
    }

    it("edits the three fields an admin manages", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderWithProviders(<OperatorsPage />, {
            routes: {
                "GET /portal/operators": { body: { items: [ADMIN, OPERATOR] } },
                "GET /portal/auth/me": { body: ME },
                "PATCH /portal/operators/op1": { body: { ...OPERATOR, displayName: "Ca sáng" } },
            },
        })

        await user.click(await screen.findByRole("button", { name: "Sửa ca.dem" }))
        const dialog = await screen.findByRole("dialog")
        const name = within(dialog).getByLabelText("Tên hiển thị")
        await user.clear(name)
        await user.type(name, "Ca sáng")
        await user.click(within(dialog).getByRole("button", { name: "Lưu" }))

        const call = fetchMock?.mock.calls.find(
            ([url, init]) => url === "/portal/operators/op1" && init?.method === "PATCH"
        )
        expect(JSON.parse(String(call?.[1]?.body))).toEqual({
            username: "ca.dem",
            displayName: "Ca sáng",
            email: "night@staff.test",
        })
    })

    it("deletes an operator only after the confirm", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderWithProviders(<OperatorsPage />, {
            routes: {
                "GET /portal/operators": { body: { items: [ADMIN, OPERATOR] } },
                "GET /portal/auth/me": { body: ME },
                "DELETE /portal/operators/op1": { status: 204, body: undefined },
            },
        })

        await user.click(await screen.findByRole("button", { name: "Xoá ca.dem" }))
        const dialog = await screen.findByRole("dialog")
        expect(within(dialog).getByText(/xoá hẳn khỏi hệ thống/)).toBeInTheDocument()
        await user.click(within(dialog).getByRole("button", { name: "Xoá" }))

        expect(
            fetchMock?.mock.calls.some(
                ([url, init]) => url === "/portal/operators/op1" && init?.method === "DELETE"
            )
        ).toBe(true)
    })

    it("offers no row actions on an admin account", async () => {
        renderWithProviders(<OperatorsPage />, {
            routes: {
                "GET /portal/operators": { body: { items: [ADMIN] } },
                "GET /portal/auth/me": { body: ME },
            },
        })

        expect(await screen.findByText("Root")).toBeInTheDocument()
        expect(screen.queryByRole("button", { name: "Sửa root" })).toBeNull()
        expect(screen.queryByRole("button", { name: "Xoá root" })).toBeNull()
    })
})
