import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render } from "@testing-library/react"

import { QuestionBlock, QuestionCard } from "@shared/deck/stage"


const image = (url: string) => ({ url, type: "image" })

function renderCard(props: Partial<Parameters<typeof QuestionBlock>[0]> = {}) {
    const view = render(<QuestionBlock question="Câu hỏi thử nghiệm" {...props} />)
    const img = view.container.querySelector("img")
    return { ...view, img }
}

describe("QuestionBlock — no media", () => {
    it("shows no well at all — the text owns the row", () => {
        const { container } = renderCard()
        expect(container.querySelector("img")).toBeNull()
        expect(container.textContent).toContain("Câu hỏi thử nghiệm")
        expect(container.textContent).not.toContain("hình ảnh câu hỏi")
    })
})

describe("QuestionBlock — any media", () => {
    it("the well hugs the image, capped on both axes", () => {
        const { img } = renderCard({ media: image("https://x/h.jpg") })
        expect(img).not.toBeNull()
        expect(img!.className).toContain("object-contain")
        expect(img!.className).toContain("max-h-[30cqw]")
        expect(img!.className).toContain("max-w-full")
        expect(img!.parentElement!.style.aspectRatio).toBe("")
        expect(img!.parentElement!.className).toContain("self-end")
    })
})

describe("QuestionBlock — degradation", () => {
    it("a broken image falls back to the placeholder, not a torn icon", () => {
        const { container, img } = renderCard({ media: image("https://x/gone.jpg") })
        fireEvent.error(img!)
        expect(container.querySelector("img")).toBeNull()
        expect(container.textContent).toContain("hình ảnh câu hỏi")
    })

    it("audio keeps a labeled well (the deck never plays inline)", () => {
        const { container } = renderCard({ media: { url: "https://x/a.mp3", type: "audio" } })
        expect(container.textContent).toContain("media: audio")
    })
})

describe("QuestionBlock — video", () => {
    afterEach(() => vi.restoreAllMocks())

    it("starts playing the moment the well mounts — the reveal is the trigger", () => {
        const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined)
        // Before the reveal the controller passes no media: nothing is on the card.
        const { container, rerender } = render(<QuestionBlock question="?" media={null} />)
        expect(container.querySelector("video")).toBeNull()

        // The reveal flips media from null to the question's video — same mount an image gets.
        rerender(<QuestionBlock question="?" media={{ url: "https://x/clip.mp4", type: "video" }} />)
        const video = container.querySelector("video")!
        expect(video).not.toBeNull()
        // No native bar: no seek bar, no volume slider over the question.
        expect(video.hasAttribute("controls")).toBe(false)
        expect(video.hasAttribute("playsinline")).toBe(true)
        expect(video.parentElement!.className).toContain("self-end")
        expect(play).toHaveBeenCalled()
    })

    it("falls back to muted when the browser refuses sound, so the clip still starts", async () => {
        const play = vi
            .spyOn(HTMLMediaElement.prototype, "play")
            .mockRejectedValueOnce(new Error("NotAllowedError"))
            .mockResolvedValueOnce(undefined)
        const { container } = render(
            <QuestionBlock question="?" media={{ url: "https://x/clip.mp4", type: "video" }} />
        )

        await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2))
        expect(container.querySelector("video")!.muted).toBe(true)
    })

    it("a new url remounts the element — the next clip replays from the top", () => {
        vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined)
        const { container, rerender } = render(
            <QuestionBlock question="?" media={{ url: "https://x/a.mp4", type: "video" }} />
        )
        const first = container.querySelector("video")!

        rerender(<QuestionBlock question="?" media={{ url: "https://x/b.mp4", type: "video" }} />)
        const second = container.querySelector("video")!
        expect(second).not.toBe(first)
        expect(second.getAttribute("src")).toBe("https://x/b.mp4")
    })

    it("a broken video falls back to the labeled well, like a broken image", () => {
        const { container } = render(
            <QuestionBlock question="?" media={{ url: "https://x/gone.mp4", type: "video" }} />
        )
        fireEvent.error(container.querySelector("video")!)
        expect(container.querySelector("video")).toBeNull()
        expect(container.textContent).toContain("hình ảnh câu hỏi")
    })
})

describe("QuestionBlock — media alignment", () => {
    it("with media: the row reserves right padding and the well sits flush right (ml-auto)", () => {
        const { container, img } = renderCard({ media: image("https://x/h.jpg") })
        const row = container.firstElementChild!
        expect(row.className).toContain("pr-[1.2cqw]")
        expect(img!.parentElement!.className).toContain("ml-auto")
    })

    it("without media: no right padding — the text owns the full row", () => {
        const { container } = renderCard()
        const row = container.firstElementChild!
        expect(row.className).not.toContain("pr-[1.2cqw]")
    })
})

describe("QuestionCard — the card's height", () => {
    it("defaults to a stage-wide 790px: the pick board's four value rows have to fit", () => {
        const { container } = render(<QuestionCard round="Về đích" question="x" />)
        expect(container.querySelector("section")!.className).toContain("h-[790px]")
    })

    it("a caller that wants its own height names it once — no second height class", () => {
        const { container } = render(<QuestionCard round="Giải mã" question="x" height="h-[150px]" />)
        const card = container.querySelector("section")!.className
        expect(card).toContain("h-[150px]")
        expect(card).not.toContain("h-[790px]")
    })
})
