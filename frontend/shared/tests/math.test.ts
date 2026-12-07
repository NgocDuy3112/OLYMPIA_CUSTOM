import { describe, expect, it } from "vitest"
import { hasMath, parseMath, type MathPiece } from "../lib/math"

/** Flattens pieces into a compact shape so assertions stay readable. */
function shape(text: string) {
    return parseMath(text).map((piece: MathPiece) => {
        if (piece.kind === "text") return `t:${piece.value}`
        return `${piece.display ? "D" : "I"}:${piece.tex}`
    })
}

function text(text: string) {
    return parseMath(text)
        .filter((piece) => piece.kind === "text")
        .map((piece) => (piece.kind === "text" ? piece.value : ""))
        .join("")
}

describe("parseMath — explicit delimiters", () => {
    it("keeps plain prose untouched", () => {
        expect(shape("Năm 2004, UNESCO thành lập mạng lưới")).toEqual([
            "t:Năm 2004, UNESCO thành lập mạng lưới",
        ])
    })

    it("splits inline $…$ out of a sentence", () => {
        expect(shape("Tính $x^2 + 1$ khi x = 2")).toEqual([
            "t:Tính ",
            "I:x^2 + 1",
            "t: khi ",
            "I:x = 2",
        ])
    })

    it("treats $$…$$ and \\[…\\] as display math", () => {
        expect(shape("$$a^2$$")).toEqual(["D:a^2"])
        expect(shape("\\[a^2\\]")).toEqual(["D:a^2"])
    })

    it("accepts the classic \\(…\\) inline form", () => {
        expect(shape("v = \\(\\frac{s}{t}\\)")).toEqual(["t:v = ", "I:\\frac{s}{t}"])
    })

    it("renders a bare environment without delimiters", () => {
        expect(shape("\\begin{align}a &= b\\end{align}")).toEqual([
            "D:\\begin{align}a &= b\\end{align}",
        ])
    })

    it("leaves an unterminated delimiter as text", () => {
        expect(shape("giá $5 không có cặp")).toEqual(["t:giá $5 không có cặp"])
    })
})

describe("parseMath — money must never become math", () => {
    it("keeps a pair of prices as text ($ followed by a digit)", () => {
        expect(shape("Giá $5 và $10")).toEqual(["t:Giá $5 và $10"])
    })

    it("keeps a closing $ followed by a digit as text", () => {
        expect(shape("Nhóm $A$5")).toEqual(["t:Nhóm $A$5"])
    })

    it("honours the \\$ escape", () => {
        expect(text("Giá \\$5")).toBe("Giá $5")
    })
})

describe("parseMath — bare formulas", () => {
    it("promotes a polynomial run", () => {
        expect(shape("Giải phương trình x^2 + 2x + 1 = 0")).toEqual([
            "t:Giải phương trình ",
            "I:x^2 + 2x + 1 = 0",
        ])
    })

    it("promotes a formula with an operator between variables", () => {
        expect(shape("Ta có v = s/t")).toEqual(["t:Ta có ", "I:v = s/t"])
    })

    it("keeps short words that carry no math signal as text", () => {
        expect(shape("Độ pH của dung dịch")).toEqual(["t:Độ pH của dung dịch"])
    })

    it("keeps acronyms and dates as text", () => {
        expect(shape("DNA")).toEqual(["t:DNA"])
        expect(shape("ngày 12/03/2026")).toEqual(["t:ngày 12/03/2026"])
        expect(shape("COVID-19")).toEqual(["t:COVID-19"])
    })

    it("keeps a chemistry-style token without a signal as text", () => {
        expect(shape("H2O và CO2")).toEqual(["t:H2O và CO2"])
    })

    it("ends a run at a line break instead of swallowing the next line", () => {
        expect(shape("x^2\ny^2")).toEqual(["I:x^2", "t:\n", "I:y^2"])
    })
})

describe("hasMath", () => {
    it("reports whether anything would render as math", () => {
        expect(hasMath("một câu thường")).toBe(false)
        expect(hasMath("có $x^2$")).toBe(true)
        expect(hasMath("")).toBe(false)
    })
})
