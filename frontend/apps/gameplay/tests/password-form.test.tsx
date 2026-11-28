import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { PasswordForm } from "@shared/settings/PasswordForm"

/**
 * `PasswordForm` is the fields half of both `/password` pages (portal at 12 chars, gameplay
 * at 8). It is rendered here from the gameplay project because `frontend/shared/tests` runs
 * in a node environment with no DOM — this is the closest jsdom home that imports it by the
 * same `@shared` path the pages use.
 */
function draw(over: Partial<React.ComponentProps<typeof PasswordForm>> = {}) {
    const onSubmit = vi.fn()
    render(<PasswordForm hasPassword minLength={8} pending={false} error={null} onSubmit={onSubmit} {...over} />)
    return onSubmit
}

describe("PasswordForm — the floor is the surface's own", () => {
    it("refuses a new password below 12 for an operator", async () => {
        const onSubmit = draw({ minLength: 12 })

        await userEvent.type(screen.getByLabelText("Mật khẩu mới"), "elevenchars")
        await userEvent.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "elevenchars")

        expect(screen.getByText("Mật khẩu cần ít nhất 12 ký tự.")).toBeTruthy()
        expect((screen.getByRole("button", { name: "Đặt mật khẩu" }) as HTMLButtonElement).disabled).toBe(true)
        expect(onSubmit).not.toHaveBeenCalled()
    })

    it("accepts the same 11 characters for a player, whose floor is 8", async () => {
        const onSubmit = draw({ minLength: 8 })

        await userEvent.type(screen.getByLabelText("Mật khẩu ban điều hành cấp"), "old-password")
        await userEvent.type(screen.getByLabelText("Mật khẩu mới"), "elevenchars")
        await userEvent.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "elevenchars")

        expect(screen.queryByText(/ít nhất/)).toBeNull()
        await userEvent.click(screen.getByRole("button", { name: "Đặt mật khẩu" }))
        expect(onSubmit).toHaveBeenCalledWith({ currentPassword: "old-password", newPassword: "elevenchars" })
    })
})

describe("PasswordForm — what it refuses before the server is bothered", () => {
    it("stops on a mismatched confirmation", async () => {
        const onSubmit = draw()

        await userEvent.type(screen.getByLabelText("Mật khẩu mới"), "correct-horse")
        await userEvent.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "correct-hors")

        expect(screen.getByText("Hai ô mật khẩu mới chưa giống nhau.")).toBeTruthy()
        expect((screen.getByRole("button", { name: "Đặt mật khẩu" }) as HTMLButtonElement).disabled).toBe(true)
        expect(onSubmit).not.toHaveBeenCalled()
    })
})

describe("PasswordForm — the first-set branch", () => {
    it("hides the current-password field and sends only the new one", async () => {
        const onSubmit = draw({ hasPassword: false })

        expect(screen.queryByLabelText("Mật khẩu ban điều hành cấp")).toBeNull()
        await userEvent.type(screen.getByLabelText("Mật khẩu mới"), "first-password")
        await userEvent.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "first-password")
        await userEvent.click(screen.getByRole("button", { name: "Đặt mật khẩu lần đầu" }))

        expect(onSubmit).toHaveBeenCalledWith({ newPassword: "first-password" })
    })
})

describe("PasswordForm — busy and error states", () => {
    it("marks the form busy and says it is saving while the request is in flight", () => {
        draw({ pending: true })

        const form = screen.getByRole("button", { name: "Đang lưu…" }).closest("form")
        expect(form?.getAttribute("aria-busy")).toBe("true")
        expect((screen.getByRole("button", { name: "Đang lưu…" }) as HTMLButtonElement).disabled).toBe(true)
    })

    it("puts the wrong-current-password message on the form, not inside a field", () => {
        draw({ currentError: "Mật khẩu hiện tại không đúng." })

        expect(screen.getByText("Mật khẩu hiện tại không đúng.")).toBeTruthy()
    })

    it("shows a server error once when there is no current-password message", () => {
        draw({ error: "Mật khẩu cần ít nhất 12 ký tự." })

        expect(screen.getByText("Mật khẩu cần ít nhất 12 ký tự.")).toBeTruthy()
    })
})
