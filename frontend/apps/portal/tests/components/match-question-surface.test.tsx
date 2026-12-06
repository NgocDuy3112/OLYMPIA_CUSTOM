import { screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { MatchQuestionSurface } from "@/features/match-question/view/MatchQuestionSurface"
import type { MatchSummary } from "@/lib/tournament"
import { renderWithProviders } from "../helpers/render"


const TOURNAMENT = "t1"
const ASSEMBLE_URL = `PATCH /portal/tournaments/${TOURNAMENT}/matches/m1/assemble`
const DETAIL_URL = `GET /portal/tournaments/${TOURNAMENT}/matches/m1`
const QUESTIONS_URL = `GET /portal/questions?ids=q9&limit=50&offset=0`
const ELIGIBLE = (bucket: string) =>
    `GET /portal/tournaments/${TOURNAMENT}/eligible-questions?kinds=TEXT&bucket=${bucket}&limit=200&offset=0`

const match: MatchSummary = {
    id: "m1",
    stageId: "s1",
    slot: 1,
    label: "Trận 1",
    status: "UPCOMING",
    scheduledAt: "2026-11-14T10:00:00.000Z",
    players: [{ kind: "user", userId: "u1", seed: 1 }],
    questions: [],
    assemblyRevision: 3,
    assembledAt: null,
    controllerId: null,
    controllerName: null,
    controllerActive: false,
}

const callKey = (call: [RequestInfo | URL, RequestInit?]) =>
    `${call[1]?.method ?? "GET"} ${String(call[0])}`

const callOf = (fetchMock: ReturnType<typeof renderWithProviders>["fetchMock"], key: string) =>
    fetchMock?.mock.calls.find((call) => callKey(call) === key)

const draw = (
    routes: Record<string, { body: unknown; status?: number }> = {},
    fixture: MatchSummary = match
) =>
    renderWithProviders(<MatchQuestionSurface tournamentId={TOURNAMENT} match={fixture} />, {
        routes: {
            [`GET /portal/tournaments/${TOURNAMENT}`]: { body: { roundRules: null } },
            [DETAIL_URL]: { body: { assemblyRevision: match.assemblyRevision, assemblyEvents: [] } },
            [ELIGIBLE("khoi-dong")]: { body: { items: [], total: 0 } },
            [ELIGIBLE("but-pha")]: { body: { items: [], total: 0 } },
            ...routes,
        },
    })

afterEach(() => {
    vi.unstubAllGlobals()
    window.history.pushState({}, "", "/")
})

describe("a question row shows what the desk needs to recognise it", () => {
    const frozen = (over: Record<string, unknown>) => ({
        _id: "f1",
        roundId: "khoi-dong",
        turnId: "phase1",
        position: 0,
        mode: "text",
        kind: "TEXT",
        questionText: "Câu hỏi",
        media: null,
        points: 10,
        payload: { acceptedAnswers: ["đáp án"] },
        sourceId: "src1",
        ...over,
    })

    it("prints the code, the answer, and the image when there is one", async () => {
        draw({}, {
            ...match,
            questions: [
                frozen({ _id: "f1", position: 4, questionText: "Sắp xếp các tỉnh…", payload: { acceptedAnswers: ["Hà Nội", "Huế"] } }),
                frozen({
                    _id: "f2",
                    position: 5,
                    questionText: "Đây là ai?",
                    payload: { acceptedAnswers: ["Nguyễn Du"] },
                    media: { url: "https://cdn.test/anh.png", type: "image" },
                }),
                frozen({
                    _id: "f3",
                    position: 6,
                    questionText: "Nghe và đoán",
                    payload: { acceptedAnswers: ["Beethoven"] },
                    media: { url: "https://cdn.test/am-thanh.mp3", type: "audio" },
                }),
            ],
        } as MatchSummary)

        expect(await screen.findByText("KD_5")).toBeInTheDocument()
        expect(screen.getByText(/Hà Nội · Huế/)).toBeInTheDocument()
        expect(screen.getByText("KD_6")).toBeInTheDocument()
        expect(screen.getByText(/Nguyễn Du/)).toBeInTheDocument()

        const image = screen.getByTitle("Mở ảnh của câu hỏi")
        expect(image.querySelector("img")).toHaveAttribute("src", "https://cdn.test/anh.png")
        expect(screen.getByTitle("Mở tệp âm thanh của câu hỏi")).toBeInTheDocument()
    })

    it("leaves no empty frame on a question without media or answer", async () => {
        draw({}, {
            ...match,
            questions: [
                frozen({ _id: "f1", questionText: "Câu không media", payload: {} }),
            ],
        } as MatchSummary)

        expect(await screen.findByText("KD_1")).toBeInTheDocument()
        expect(screen.queryByTitle("Mở ảnh của câu hỏi")).toBeNull()
        expect(screen.queryByText(/Đáp án:/)).toBeNull()
    })
})

describe("the match's Câu hỏi tab", () => {
    it("offers the bank's upload and the compose door — and no manual Save button", async () => {
        draw()

        expect(await screen.findByRole("button", { name: /Nhập đề/ })).toBeInTheDocument()
        expect(screen.getByRole("button", { name: /Sửa câu hỏi/ })).toBeInTheDocument()
        expect(screen.queryByRole("button", { name: /Lưu ·/ })).toBeNull()
    })

    it("autosaves a question dropped in from the bank, keeping the editor open", async () => {
        window.history.pushState({}, "", "/?add=q9")
        const { fetchMock } = draw({
            [QUESTIONS_URL]: {
                body: {
                    items: [
                        {
                            id: "q9",
                            kind: "TEXT",
                            questionText: "Câu bứt phá",
                            tags: ["but-pha"],
                            payload: {},
                        },
                    ],
                    total: 1,
                },
            },
            [DETAIL_URL]: { body: { assemblyRevision: 7, assemblyEvents: [] } },
            [ASSEMBLE_URL]: { body: { assemblyRevision: 4 } },
        })

        expect(await screen.findByRole("button", { name: /Xong/ })).toBeInTheDocument()
        expect(await screen.findByText(/Đã thêm 1 câu — tự lưu sau thao tác/)).toBeInTheDocument()

        const saved = await waitFor(
            () => {
                const call = callOf(fetchMock, ASSEMBLE_URL)
                expect(call).toBeTruthy()
                return call
            },
            { timeout: 4000 }
        )

        const body = JSON.parse(String(saved![1]?.body))
        expect(body.baseRevision).toBe(7)
        expect(body.questions.map((entry: { sourceId: string }) => entry.sourceId)).toContain("q9")

        expect(await screen.findByText(/Đã lưu — revision 4/)).toBeInTheDocument()
        expect(screen.getByRole("button", { name: /Xong/ })).toBeInTheDocument()
        expect(screen.queryByRole("button", { name: /Lưu ·/ })).toBeNull()
    })

    it("refuses to save while the live match detail (and its revision) is missing", async () => {
        window.history.pushState({}, "", "/?add=q9")
        const { fetchMock } = draw({
            [QUESTIONS_URL]: {
                body: {
                    items: [
                        {
                            id: "q9",
                            kind: "TEXT",
                            questionText: "Câu bứt phá",
                            tags: ["but-pha"],
                            payload: {},
                        },
                    ],
                    total: 1,
                },
            },
            [DETAIL_URL]: { status: 500, body: { message: "detail down" } },
        })

        expect(await screen.findByText(/Đã thêm 1 câu — tự lưu sau thao tác/)).toBeInTheDocument()
        await new Promise((resolve) => setTimeout(resolve, 1200))

        expect(callOf(fetchMock, ASSEMBLE_URL)).toBeUndefined()
    })

    it("hides the whole desk once the match is past UPCOMING", async () => {
        draw({}, { ...match, status: "FINISHED" })

        expect(await screen.findByText(/Chỉ sửa được khi trận còn UPCOMING/)).toBeInTheDocument()
        expect(screen.queryByRole("button", { name: /Nhập đề/ })).toBeNull()
        expect(screen.queryByRole("button", { name: /Sửa câu hỏi/ })).toBeNull()
    })
})
