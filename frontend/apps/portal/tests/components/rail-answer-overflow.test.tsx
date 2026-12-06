import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { RailAnswerLine } from "@shared/deck/rail-answer"

describe("RailAnswerLine — long answer with a timestamp", () => {
    it("gives the answer one line when a time has to share the card", () => {
        render(
            <RailAnswerLine
                answer="Ao ma sao từ khoá không"
                answeredMs={10793}
            />
        )

        const answer = screen.getByText("Ao ma sao từ khoá không")
        // The card is a fixed height: two lines of answer pushed the time off the bottom.
        expect(answer.className).toContain("line-clamp-1")
        expect(answer.className).toContain("overflow-hidden")
        expect(answer.className).toContain("shrink")
        expect(answer.getAttribute("title")).toBe("Ao ma sao từ khoá không")
    })

    it("lets an answer with no time take two lines", () => {
        render(<RailAnswerLine answer="Ao ma sao từ khoá không" />)

        expect(screen.getByText("Ao ma sao từ khoá không").className).toContain("line-clamp-2")
    })

    it("counts the bell as a time: it shares the row too", () => {
        render(<RailAnswerLine answer="Ao ma sao" buzzed buzzMs={2500} />)

        expect(screen.getByText("Ao ma sao").className).toContain("line-clamp-1")
        expect(screen.getByLabelText("Đã bấm chuông")).toBeInTheDocument()
    })

    it("shows the elapsed time as ss.mmm on its own line", () => {
        render(<RailAnswerLine answer="Ao ma sao" answeredMs={10793} />)

        expect(screen.getByText("10.793")).toBeInTheDocument()
    })
})
