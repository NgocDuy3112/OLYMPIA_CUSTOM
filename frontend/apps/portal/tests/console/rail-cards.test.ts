import { describe, expect, it, vi } from "vitest"
import { railCardsOf, type RailCardsInput } from "@/console/lib/rail-cards"
import type { GiaiMaConsole, KhoiDongConsole, QuestionAnswerRow, VeDichConsole } from "@/lib/live"
import type { PeerControls } from "@shared/lib/rtc"


const TABLE = [
    { id: "u1", displayName: "An", points: 10, rank: 1 },
    { id: "u2", displayName: "Bình", points: 20, rank: 2 },
]

function row(over: Partial<QuestionAnswerRow> = {}): QuestionAnswerRow {
    return {
        userId: "u1",
        questionId: "q1",
        verdict: null,
        pointsAwarded: null,
        value: { text: "một đáp án" },
        ...over,
    } as QuestionAnswerRow
}

function input(over: Partial<RailCardsInput> = {}): RailCardsInput {
    return {
        table: TABLE,
        rows: [],
        answerRows: [],
        roundId: "khoi-dong",
        railVariant: "compact",
        railQ: null,
        railQuestion: null,
        judgingId: null,
        resolvingId: null,
        target: null,
        selectedIds: new Set<string>(),
        videoOf: () => null,
        peerControls: new Map(),
        giaiMa: null,
        veDich: null,
        khoiDong: null,
        ...over,
    }
}

const ringOf = (cards: ReturnType<typeof railCardsOf>, id: string) =>
    cards.find((c) => c.id === id)?.ring
const badgeOf = (cards: ReturnType<typeof railCardsOf>, id: string) =>
    cards.find((c) => c.id === id)?.badge?.text
const iconOf = (cards: ReturnType<typeof railCardsOf>, id: string) =>
    cards.find((c) => c.id === id)?.icon

describe("railCardsOf — one card per score row", () => {
    it("keeps the table order and copies id/name/points", () => {
        const cards = railCardsOf(input())
        expect(cards.map((c) => c.id)).toEqual(["u1", "u2"])
        expect(cards.map((c) => c.name)).toEqual(["An", "Bình"])
        expect(cards.map((c) => c.points)).toEqual([10, 20])
    })

    it("attaches the camera the transport hands out, per id", () => {
        const track = { id: "track-u2" } as never
        const cards = railCardsOf(input({ videoOf: (id) => (id === "u2" ? track : null) }))
        expect(cards.find((c) => c.id === "u2")?.video).toBe(track)
        expect(cards.find((c) => c.id === "u1")?.video).toBeNull()
    })
})

describe("railCardsOf — the ring: giai-ma marks the multi-select, other rounds the target", () => {
    it("rings the selected set on giai-ma", () => {
        const cards = railCardsOf(input({
            roundId: "giai-ma",
            judgingId: "q1",
            selectedIds: new Set(["u2"]),
            target: "u1",
        }))
        expect(ringOf(cards, "u2")).toBe("selected")
        expect(ringOf(cards, "u1")).toBeUndefined()
    })

    it("reads a stale selection as nothing (no judging id)", () => {
        const cards = railCardsOf(input({
            roundId: "giai-ma",
            judgingId: null,
            selectedIds: new Set(["u2"]),
        }))
        expect(cards.every((c) => c.ring === undefined)).toBe(true)
    })

    it("rings the verdict target on the other rounds", () => {
        const cards = railCardsOf(input({ roundId: "but-pha", judgingId: "q1", target: "u1" }))
        expect(ringOf(cards, "u1")).toBe("selected")
        expect(ringOf(cards, "u2")).toBeUndefined()
    })

    it("rings nothing when no question is being judged or resolved", () => {
        const cards = railCardsOf(input({ roundId: "but-pha", target: "u1" }))
        expect(cards.every((c) => c.ring === undefined)).toBe(true)
    })

    it("rings the seat the controller just picked, before any question opens", () => {
        const cards = railCardsOf(input({
            roundId: "ve-dich",
            target: null,
            selectedPlayerId: "u2",
            veDich: { phase: 2, turnPlayerId: "u2" } as never,
        }))
        expect(ringOf(cards, "u2")).toBe("selected")
        expect(ringOf(cards, "u1")).toBeUndefined()
    })

    it("the open question's answerer is the engine's subject — active, never picked", () => {
        // With a question open, ve-dich's selectedPlayerId is open.Answerer: the
        // engine naming its own subject, not a console pick. Reading it as
        // "picked" lit the card while the console held no tick.
        const cards = railCardsOf(input({
            roundId: "ve-dich",
            judgingId: "q1",
            resolvingId: "q1",
            selectedPlayerId: "u1",
            veDich: { phase: 2, turnPlayerId: "u1", answererId: "u1" } as never,
        }))
        expect(ringOf(cards, "u1")).toBe("active")
        expect(ringOf(cards, "u2")).toBeUndefined()
    })

    it("a console tick on that same seat still reads picked", () => {
        const cards = railCardsOf(input({
            roundId: "ve-dich",
            judgingId: "q1",
            selectedPlayerId: "u1",
            selectedIds: new Set(["u1"]),
        }))
        expect(ringOf(cards, "u1")).toBe("selected")
    })

    it("lights only the player the controller picked, never the turn's first seat", () => {
        const cards = railCardsOf(input({
            roundId: "ve-dich",
            resolvingId: "q1",
            target: "u2",
            veDich: { phase: 2, turnPlayerId: "u1" } as never,
        }))
        expect(ringOf(cards, "u2")).toBe("selected")
        expect(ringOf(cards, "u1")).toBeUndefined()
    })
})

describe("railCardsOf — the answers rail", () => {
    it("leaves the bottom lines off a compact rail", () => {
        const cards = railCardsOf(input({ rows: [row()], railVariant: "compact", railQ: "q1", judgingId: "q1" }))
        expect(cards[0].answer).toBeUndefined()
        expect(cards[0].value).toBeUndefined()
    })

    it("shows the answer text and the answer time — never a separate points label", () => {
        const cards = railCardsOf(input({
            rows: [row({ pointsAwarded: 15, verdict: "INCORRECT", answeredMs: 3261 })],
            railVariant: "answers",
            railQ: "q1",
            judgingId: "q1",
        }))
        expect(cards[0].answer).toBe("một đáp án")
        expect(cards[0].value).toBeUndefined()
        expect(cards[0].answeredMs).toBe(3261)
    })

    it("keeps the answer text while the verdict is still open", () => {
        const pending = railCardsOf(input({
            rows: [row({ verdict: null })], railVariant: "answers", railQ: "q1", judgingId: "q1",
        }))
        expect(pending[0].answer).toBe("một đáp án")
        expect(pending[0].value).toBeUndefined()
    })

    it("shows an em dash for a player who did not answer", () => {
        const cards = railCardsOf(input({ railVariant: "answers", railQ: "q1", judgingId: "q1" }))
        expect(cards.map((c) => c.answer)).toEqual(["—", "—"])
        expect(cards.map((c) => c.value)).toEqual([undefined, undefined])
    })

    it("does not describe answers with no question in hand", () => {
        const cards = railCardsOf(input({ rows: [row()], railVariant: "answers", railQ: null }))
        expect(cards[0].answer).toBeUndefined()
    })
})

describe("railCardsOf — the live answerer wears the purple card", () => {
    it("marks ve-dich's buzz winner", () => {
        const veDich = { buzzerId: "u2", power: null } as unknown as VeDichConsole
        const cards = railCardsOf(input({ roundId: "ve-dich", veDich }))
        expect(cards.find((c) => c.id === "u2")?.buzzing).toBe(true)
        expect(cards.find((c) => c.id === "u1")?.buzzing).toBeUndefined()
    })

    it("keeps Về đích's held press off the card — its row is the one mark", () => {
        // The press is a server verdict in Về đích, so the card must not also flash the
        // held copy: that played the mark twice, milliseconds apart.
        const veDich = { buzzerId: null, power: null } as unknown as VeDichConsole
        const cards = railCardsOf(input({
            roundId: "ve-dich", veDich, judgingId: "q1", overrides: { "q1:u1": true },
        }))
        expect(cards[0].heldVerdicts).toBeUndefined()
    })

    it("still hands Bứt phá's held press to the card — that round holds it until the close", () => {
        const cards = railCardsOf(input({
            roundId: "but-pha", judgingId: "q1", overrides: { "q1:u1": true },
        }))
        expect(cards[0].heldVerdicts).toEqual({ q1: "CORRECT" })
    })

    it("hands the card a bell and the buzz time, never the words", () => {
        const veDich = { buzzerId: "u2", buzzerMs: 1240, power: null } as unknown as VeDichConsole
        const cards = railCardsOf(input({ roundId: "ve-dich", veDich }))
        const buzzer = cards.find((c) => c.id === "u2")
        expect(buzzer?.buzzed).toBe(true)
        expect(buzzer?.buzzMs).toBe(1240)
        // The card draws the bell itself; no sentence is stored for it.
        expect(buzzer?.answer).toBeUndefined()
        expect(buzzer?.value).toBeUndefined()
        expect(cards.find((c) => c.id === "u1")?.buzzed).toBeUndefined()
    })

    it("marks nobody on khởi động — the batch has no single answerer", () => {
        const khoiDong = { questionIndex: 0, questionCount: 6, windowOpen: true } as KhoiDongConsole
        const cards = railCardsOf(input({ roundId: "khoi-dong", khoiDong }))
        expect(cards.every((c) => c.buzzing === undefined)).toBe(true)
    })

    it("marks nobody on a round whose buzz belongs to another mechanic", () => {
        const khoiDong = { questionIndex: 0, questionCount: 6, windowOpen: true } as KhoiDongConsole
        const cards = railCardsOf(input({ roundId: "but-pha", khoiDong }))
        expect(cards.every((c) => c.buzzing === undefined)).toBe(true)
    })
})

describe("railCardsOf — the voice map", () => {
    it("marks a seat from the server map even with no RTC handle", () => {
        // A device the console's room does not carry (a phone on another network) still
        // reports its own mic and ear; the card must draw that.
        const cards = railCardsOf(input({
            voice: { u2: { micOn: false, deafen: true } },
        }))

        expect(cards.find((c) => c.id === "u2")?.micOn).toBe(false)
        expect(cards.find((c) => c.id === "u2")?.audioMuted).toBe(true)
        expect(cards.find((c) => c.id === "u1")?.micOn).toBeUndefined()
    })

    it("prefers the report over a stale peer control", () => {
        const controls = new Map([
            ["u1", {
                isMicOn: true,
                isAudioMuted: false,
                isVideoHidden: false,
                togglePlayerAudio: () => {},
                togglePlayerVideo: () => {},
                togglePlayerMic: () => {},
                togglePlayerCam: () => {},
            }],
        ])
        const cards = railCardsOf(input({
            peerControls: controls,
            voice: { u1: { micOn: false, deafen: true } },
        }))

        expect(cards.find((c) => c.id === "u1")?.micOn).toBe(false)
        expect(cards.find((c) => c.id === "u1")?.audioMuted).toBe(true)
    })
})

describe("railCardsOf — badges belong to the round", () => {
    it("shows the player's keyword answer on the badge once locked (giai-ma)", () => {
        const giaiMa = {
            players: [
                { id: "u1", keywordLocked: true, eliminated: false },
                { id: "u2", keywordLocked: false, eliminated: true },
            ],
        } as unknown as GiaiMaConsole
        const cards = railCardsOf(input({
            roundId: "giai-ma",
            giaiMa,
            keywordQuestionId: "k1",
            // The keyword is not the hint on stage: its row lives in the round's whole
            // answer set, which is where the badge has to read it from.
            rows: [row({ questionId: "h2", userId: "u1", value: { text: "một gợi ý" } })],
            answerRows: [row({ questionId: "k1", userId: "u1", value: { text: "MƯA" } })],
        }))
        expect(badgeOf(cards, "u1")).toBe("MƯA")
        expect(cards.find((c) => c.id === "u1")?.answer).toBe("MƯA")
        expect(cards.find((c) => c.id === "u1")?.keywordSubmitted).toBe(true)
        expect(cards.find((c) => c.id === "u1")?.dimmed).toBeUndefined()
        expect(badgeOf(cards, "u2")).toBeUndefined()
        expect(cards.find((c) => c.id === "u2")?.dimmed).toBe(true)
    })

    it("never writes the word 'Từ khoá' over a contestant's answer", () => {
        // Locked but the row has not arrived yet: the card says it was submitted, not
        // the round's name for the question.
        const giaiMa = {
            players: [{ id: "u1", keywordLocked: true, eliminated: false }],
        } as unknown as GiaiMaConsole
        const cards = railCardsOf(input({ roundId: "giai-ma", giaiMa, keywordQuestionId: "k1" }))

        expect(badgeOf(cards, "u1")).toBe("Đã nộp")
        expect(badgeOf(cards, "u1")).not.toBe("TỪ KHOÁ")
    })

    it("puts the star on the answerer (ve-dich)", () => {
        const star = { power: "STAR", answererId: "u1" } as unknown as VeDichConsole
        const cards = railCardsOf(input({ roundId: "ve-dich", veDich: star }))
        expect(iconOf(cards, "u1")).toBe("star")
        expect(iconOf(cards, "u2")).toBeUndefined()
    })

    it("a staged power marks only the turn player (ve-dich)", () => {
        const veDich = {
            power: null, answererId: null,
            turnPlayerId: "u2", stagedPower: { power: "STAR" },
        } as unknown as VeDichConsole
        const cards = railCardsOf(input({ roundId: "ve-dich", veDich }))
        expect(iconOf(cards, "u2")).toBe("star")
        expect(iconOf(cards, "u1")).toBeUndefined()
    })

    it("does not read a ve-dich icon on another round", () => {
        const veDich = { power: "STAR", answererId: "u1" } as unknown as VeDichConsole
        const cards = railCardsOf(input({ roundId: "giai-ma", veDich }))
        expect(cards.every((c) => c.icon === undefined)).toBe(true)
    })
})

describe("railCardsOf — peer controls per player", () => {
    const controlsFor = (over: Partial<PeerControls> = {}) => {
        const togglePlayerAudio = vi.fn()
        const togglePlayerVideo = vi.fn()
        const togglePlayerMic = vi.fn()
        const togglePlayerCam = vi.fn()
        const controls = {
            isMicOn: true,
            isAudioMuted: false,
            isVideoHidden: false,
            togglePlayerAudio,
            togglePlayerVideo,
            togglePlayerMic,
            togglePlayerCam,
            ...over,
        }
        return { controls, togglePlayerAudio, togglePlayerVideo, togglePlayerMic }
    }

    it("copies mic and mute state onto the matching card only", () => {
        const u1 = controlsFor({ isMicOn: false, isAudioMuted: true })
        const u2 = controlsFor({ isMicOn: true, isAudioMuted: false })
        const cards = railCardsOf(input({
            peerControls: new Map([
                ["u1", u1.controls],
                ["u2", u2.controls],
            ]),
        }))

        const an = cards.find((c) => c.id === "u1")
        const binh = cards.find((c) => c.id === "u2")
        expect(an?.micOn).toBe(false)
        expect(an?.audioMuted).toBe(true)
        expect(binh?.micOn).toBe(true)
        expect(binh?.audioMuted).toBe(false)
    })

    it("keeps the state only — the card reports a closed mic, it never mixes the room", () => {
        const u1 = controlsFor({ isMicOn: false, isAudioMuted: true })
        const cards = railCardsOf(input({
            peerControls: new Map([["u1", u1.controls]]),
        }))

        const an = cards.find((c) => c.id === "u1")
        // The card draws MicOff/VolumeX from these two flags; the buttons that used to
        // route toggles are gone, so nothing is handed over to press.
        expect(an?.micOn).toBe(false)
        expect(an?.audioMuted).toBe(true)
        expect(an?.onToggleAudio).toBeUndefined()
        expect(an?.onToggleVideo).toBeUndefined()
        expect(an?.onToggleMic).toBeUndefined()
        expect(u1.togglePlayerAudio).not.toHaveBeenCalled()
    })

    it("leaves a card without controls bare so the mark stays hidden", () => {
        const cards = railCardsOf(input({ peerControls: new Map() }))
        const an = cards.find((c) => c.id === "u1")
        expect(an?.micOn).toBeUndefined()
        expect(an?.audioMuted).toBeUndefined()
    })

})

describe("railCardsOf — the verdicts the card marks", () => {
    const verdictsOf = (cards: ReturnType<typeof railCardsOf>, id: string) =>
        cards.find((c) => c.id === id)?.verdicts

    it("gives each seat the graded questions of the round, keyed by question", () => {
        const cards = railCardsOf(input({
            roundId: "ve-dich",
            // The rail shows one question; the card needs the whole round or the
            // verdict of the question just resolved would never reach it.
            rows: [],
            answerRows: [
                row({ questionId: "q1", userId: "u1", verdict: "CORRECT" }),
                row({ questionId: "q2", userId: "u1", verdict: "INCORRECT" }),
                row({ questionId: "q1", userId: "u2", verdict: null }),
            ],
        }))

        expect(verdictsOf(cards, "u1")).toEqual({ q1: "CORRECT", q2: "INCORRECT" })
    })

    it("carries no entry for a question nobody graded", () => {
        const cards = railCardsOf(input({
            roundId: "ve-dich",
            answerRows: [
                row({ questionId: "q1", userId: "u1", verdict: null }),
                row({ questionId: "q2", userId: "u2", verdict: "CORRECT" }),
            ],
        }))

        expect(verdictsOf(cards, "u1")).toEqual({})
        expect(verdictsOf(cards, "u2")).toEqual({ q2: "CORRECT" })
    })
})
