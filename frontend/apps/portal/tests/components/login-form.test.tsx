import { afterEach, describe, expect, it, vi } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"

import { LoginForm } from "@/components/login-form"
import { renderWithProviders, stubFetch } from "../helpers/render"

function renderLoginForm() {
    return renderWithProviders(
        <MemoryRouter initialEntries={["/login"]}>
            <Routes>
                <Route path="/login" element={<LoginForm />} />
                <Route path="/" element={<p>dashboard</p>} />
            </Routes>
        </MemoryRouter>,
    )
}

async function submitCredentials(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText("Tên đăng nhập"), "ADMIN")
    await user.type(screen.getByLabelText("Mật khẩu"), "correct horse battery")
    await user.click(screen.getByRole("button", { name: "Tiếp tục" }))
}

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("LoginForm", () => {
    it("asks only for a code when the account is already enrolled", async () => {
        const user = userEvent.setup()
        stubFetch({ "POST /portal/auth/login": { body: { state: "mfa", pendingToken: "p1" } } })
        renderLoginForm()

        await submitCredentials(user)

        expect(await screen.findByText("Mã xác thực hai lớp")).toBeInTheDocument()
        expect(screen.queryByText(/Nhập tay/)).not.toBeInTheDocument()
    })

    it("shows a QR and the raw secret on first login", async () => {
        const user = userEvent.setup()
        stubFetch({
            "POST /portal/auth/login": {
                body: {
                    state: "enroll",
                    pendingToken: "p2",
                    otpauthUri: "otpauth://totp/OC:ADMIN?secret=JBSWY3DPEHPK3PXP&issuer=OC",
                },
            },
        })
        renderLoginForm()

        await submitCredentials(user)

        expect(await screen.findByText("Thiết lập ứng dụng xác thực")).toBeInTheDocument()
        expect(screen.getByTitle("Mã QR thiết lập ứng dụng xác thực")).toBeInTheDocument()
        expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument()
    })

    it("submits the code and lands on the dashboard", async () => {
        const user = userEvent.setup()
        const fetchMock = stubFetch({
            "POST /portal/auth/login": { body: { state: "mfa", pendingToken: "p3" } },
            "POST /portal/auth/mfa": { body: { ok: true } },
        })
        renderLoginForm()

        await submitCredentials(user)
        await user.type(await screen.findByRole("textbox"), "123456")
        await user.click(screen.getByRole("button", { name: "Xác nhận" }))

        expect(await screen.findByText("dashboard")).toBeInTheDocument()
        expect(fetchMock).toHaveBeenCalledWith(
            "/portal/auth/mfa",
            expect.objectContaining({
                method: "POST",
                body: JSON.stringify({ pendingToken: "p3", code: "123456" }),
            }),
        )
    })

    it("explains a reused code and clears the field", async () => {
        const user = userEvent.setup()
        stubFetch({
            "POST /portal/auth/login": { body: { state: "mfa", pendingToken: "p4" } },
            "POST /portal/auth/mfa": {
                body: { message: "This code was already used" },
                status: 401,
            },
        })
        renderLoginForm()

        await submitCredentials(user)
        const otp = await screen.findByRole("textbox")
        await user.type(otp, "111111")
        await user.click(screen.getByRole("button", { name: "Xác nhận" }))

        expect(await screen.findByRole("alert")).toHaveTextContent(/đã dùng rồi/)
        expect(otp).toHaveValue("")
    })

    it("does not claim reuse for a code that simply did not match", async () => {
        const user = userEvent.setup()
        stubFetch({
            "POST /portal/auth/login": { body: { state: "mfa", pendingToken: "p6" } },
            "POST /portal/auth/mfa": {
                body: { message: "That code didn't match" },
                status: 401,
            },
        })
        renderLoginForm()

        await submitCredentials(user)
        await user.type(await screen.findByRole("textbox"), "333333")
        await user.click(screen.getByRole("button", { name: "Xác nhận" }))

        const alert = await screen.findByRole("alert")
        expect(alert).toHaveTextContent(/Mã không đúng/)
        expect(alert).not.toHaveTextContent(/đã dùng rồi/)
    })

    it("returns to the credentials step when the pending token expires", async () => {
        const user = userEvent.setup()
        stubFetch({
            "POST /portal/auth/login": { body: { state: "mfa", pendingToken: "p5" } },
            "POST /portal/auth/mfa": {
                body: { message: "Login session expired, start again" },
                status: 401,
            },
        })
        renderLoginForm()

        await submitCredentials(user)
        await user.type(await screen.findByRole("textbox"), "222222")
        await user.click(screen.getByRole("button", { name: "Xác nhận" }))

        expect(await screen.findByText("Đăng nhập")).toBeInTheDocument()
        expect(screen.getByRole("alert")).toHaveTextContent(/hết hạn/)
    })

    it("shows the server's message for bad credentials", async () => {
        const user = userEvent.setup()
        stubFetch({
            "POST /portal/auth/login": {
                body: { message: "Invalid username or password" },
                status: 401,
            },
        })
        renderLoginForm()

        await submitCredentials(user)

        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Invalid username or password"
        )
    })

    it("explains a rate limit instead of showing the raw 429", async () => {
        const user = userEvent.setup()
        stubFetch({
            "POST /portal/auth/login": {
                body: { message: "Rate limit exceeded, retry in 42 seconds" },
                status: 429,
            },
        })
        renderLoginForm()

        await submitCredentials(user)

        expect(await screen.findByRole("alert")).toHaveTextContent(/quá nhiều lần/)
    })
})