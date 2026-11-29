import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it } from "vitest"
import { PrivacyPage } from "@shared/privacy/PrivacyPage"

describe("privacy copy matches the registration that actually exists", () => {
    it("says contestants create their own account, and never promises a staff-issued password", () => {
        render(
            <MemoryRouter>
                <PrivacyPage />
            </MemoryRouter>
        )

        expect(screen.getByText(/là tài khoản bạn tự tạo/)).toBeTruthy()
        expect(screen.getByText(/Ban tổ chức không tạo tài khoản/)).toBeTruthy()
        expect(screen.queryByText(/mật khẩu đầu tiên do ban điều hành cấp/)).toBeNull()
        expect(screen.queryByText(/Thí sinh không tự đăng ký/)).toBeNull()
    })
})
