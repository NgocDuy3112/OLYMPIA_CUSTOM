import { afterEach, describe, expect, it, vi } from "vitest"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"

import { AccountPage } from "@/pages/AccountPage"
import { renderWithProviders } from "../helpers/render"

afterEach(() => {
    vi.unstubAllGlobals()
})

const ME = {
    id: "op1",
    username: "ngoc.duy",
    displayName: "Ngọc Duy",
    role: "OPERATOR",
    emailVerified: false,
    totpEnabled: true,
    avatarUrl: null,
    email: "duy@example.com",
    hasPassword: true,
    discordId: "123456789012345678",
}

function renderAccount(me: unknown = ME) {
    return renderWithProviders(
        <MemoryRouter initialEntries={["/account"]}>
            <Routes>
                <Route path="/account" element={<AccountPage />} />
                <Route path="/password" element={<p>password page</p>} />
            </Routes>
        </MemoryRouter>,
        { routes: { "GET /portal/auth/me": { body: me } } },
    )
}

describe("AccountPage", () => {
    it("shows the three blocks the operator can act on", async () => {
        renderAccount()

        expect(await screen.findByRole("region", { name: "Hồ sơ" })).toBeInTheDocument()
        expect(screen.getByRole("region", { name: "Bảo mật" })).toBeInTheDocument()
        expect(screen.getByRole("region", { name: "Phiên đăng nhập" })).toBeInTheDocument()
    })

    it("reads the profile from me instead of offering an edit form", async () => {
        renderAccount()

        // Q4: the profile is read-only in v1 — the operator sees it, the admin changes it.
        expect(await screen.findByText("Ngọc Duy")).toBeInTheDocument()
        expect(screen.getByText("ngoc.duy")).toBeInTheDocument()
        expect(screen.getByText("duy@example.com")).toBeInTheDocument()
        expect(screen.getByText("Chưa xác thực")).toBeInTheDocument()
        expect(screen.getByText("123456789012345678")).toBeInTheDocument()
        expect(screen.getByText(/liên hệ admin/i)).toBeInTheDocument()
        expect(screen.queryByRole("textbox")).toBeNull()
    })

    it("says so plainly when the account has no email", async () => {
        renderAccount({ ...ME, email: null, emailVerified: false })

        expect(await screen.findByText("Chưa có email")).toBeInTheDocument()
    })

    it("shows the MFA state the server reports", async () => {
        renderAccount()

        expect(await screen.findByText("Đang bật")).toBeInTheDocument()
    })

    it("sends the operator to /password instead of embedding a second password form", async () => {
        const user = userEvent.setup()
        renderAccount()

        await user.click(await screen.findByRole("link", { name: "Đổi mật khẩu" }))

        expect(await screen.findByText("password page")).toBeInTheDocument()
    })

    it("re-enrolls MFA with the current password and confirms with the new device's code", async () => {
        const user = userEvent.setup()
        const { fetchMock } = renderWithProviders(
            <MemoryRouter initialEntries={["/account"]}>
                <Routes>
                    <Route path="/account" element={<AccountPage />} />
                </Routes>
            </MemoryRouter>,
            {
                routes: {
                    "GET /portal/auth/me": { body: ME },
                    "POST /portal/auth/mfa/reenroll": {
                        body: {
                            pendingToken: "pending-1",
                            otpauthUri: "otpauth://totp/AOC:ngoc.duy?secret=JBSWY3DPEHPK3PXP&issuer=AOC",
                        },
                    },
                    "POST /portal/auth/mfa": { body: { ok: true } },
                },
            },
        )

        await user.click(await screen.findByRole("button", { name: "Đổi thiết bị xác thực" }))
        const dialog = await screen.findByRole("dialog")

        await user.type(within(dialog).getByLabelText("Mật khẩu hiện tại"), "correct horse battery")
        await user.click(within(dialog).getByRole("button", { name: "Tiếp tục" }))

        expect(await within(dialog).findByTitle("Mã QR của thiết bị xác thực mới")).toBeInTheDocument()
        expect(within(dialog).getByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument()

        await user.type(within(dialog).getByRole("textbox"), "123456")
        await user.click(within(dialog).getByRole("button", { name: "Xác nhận" }))

        expect(await screen.findByRole("status")).toHaveTextContent(/Đã đổi thiết bị xác thực/)

        const calls = fetchMock!.mock.calls
        const reenroll = calls.find(([url]) => url === "/portal/auth/mfa/reenroll")
        expect(JSON.parse(String(reenroll?.[1]?.body))).toEqual({
            currentPassword: "correct horse battery",
        })
        const confirm = calls.find(([url]) => url === "/portal/auth/mfa")
        expect(JSON.parse(String(confirm?.[1]?.body))).toEqual({
            pendingToken: "pending-1",
            code: "123456",
        })
        // The confirm refetches `me` — that is what turns the badge back to "Đang bật".
        expect(calls.some(([url]) => url === "/portal/auth/me")).toBe(true)
    })

    it("keeps the dialog open and says why when the password is wrong", async () => {
        const user = userEvent.setup()
        renderWithProviders(
            <MemoryRouter initialEntries={["/account"]}>
                <Routes>
                    <Route path="/account" element={<AccountPage />} />
                </Routes>
            </MemoryRouter>,
            {
                routes: {
                    "GET /portal/auth/me": { body: ME },
                    "POST /portal/auth/mfa/reenroll": {
                        status: 401,
                        body: { message: "Mật khẩu hiện tại không đúng." },
                    },
                },
            },
        )

        await user.click(await screen.findByRole("button", { name: "Đổi thiết bị xác thực" }))
        const dialog = await screen.findByRole("dialog")
        await user.type(within(dialog).getByLabelText("Mật khẩu hiện tại"), "wrong")
        await user.click(within(dialog).getByRole("button", { name: "Tiếp tục" }))

        expect(await within(dialog).findByText("Mật khẩu hiện tại không đúng.")).toBeInTheDocument()
        expect(screen.getByRole("dialog")).toBeInTheDocument()
    })

    it("offers Sign out in the session block", async () => {
        renderAccount()

        expect(
            await screen.findByRole("button", { name: /Đăng xuất/ })
        ).toBeInTheDocument()
    })
})
