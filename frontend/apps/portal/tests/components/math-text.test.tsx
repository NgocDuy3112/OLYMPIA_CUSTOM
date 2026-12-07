import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { MathText } from "@shared/ui/math-text"

/**
 * The stage, the console and the question bank all render through MathText, so a
 * regression here is visible on the projector. KaTeX output is HTML, so the assertions
 * read the rendered DOM rather than text nodes.
 */
describe("MathText", () => {
    it("renders a formula into KaTeX markup", () => {
        const { container } = render(<MathText text="Tính $x^2$" />)
        expect(container.querySelector(".katex")).not.toBeNull()
        expect(container.textContent).toContain("Tính")
    })

    it("keeps prose as plain text, untouched", () => {
        const { container } = render(<MathText text="Mạng lưới các Thành phố Sáng tạo" />)
        expect(container.querySelector(".katex")).toBeNull()
        expect(container.textContent).toBe("Mạng lưới các Thành phố Sáng tạo")
    })

    it("falls back to the raw source when KaTeX rejects the formula", () => {
        const { container } = render(<MathText text="Sai: $\\frac{1}{$" />)
        expect(container.querySelector(".katex-error")).toBeNull()
        expect(container.textContent).toContain("\\frac{1}{")
    })

    it("renders display math on its own block", () => {
        const { container } = render(<MathText text="$$a^2 + b^2$$" />)
        expect(container.querySelector(".katex-display")).not.toBeNull()
    })

    it("renders nothing for empty content", () => {
        const { container } = render(<MathText text={null} />)
        expect(container.textContent).toBe("")
        expect(container.querySelector(".katex")).toBeNull()
    })

    it("honours the element and title it is given", () => {
        render(<MathText as="p" title="x mũ 2" text="$x^2$" />)
        const node = screen.getByTitle("x mũ 2")
        expect(node.tagName).toBe("P")
    })
})
