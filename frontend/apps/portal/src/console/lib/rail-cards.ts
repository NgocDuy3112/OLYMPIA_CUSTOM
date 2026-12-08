import type { RemoteVideoTrack } from "livekit-client"
import type { CardData } from "@/components/stage/rail"
import { valueText } from "@/components/stage/ledger"
import type {
    ConsoleQuestion,
    GiaiMaConsole,
    KhoiDongConsole,
    Projection,
    QuestionAnswerRow,
    VeDichConsole,
} from "@/lib/live"
import type { RtcPeerControlsMap } from "@shared/lib/rtc"
import type { SeatVerdicts } from "@shared/deck/score-flash"

export interface RailCardsInput {
    table: Projection["table"]
    rows: QuestionAnswerRow[]
    answerRows: QuestionAnswerRow[]
    roundId: string
    railVariant: "compact" | "answers"
    railQ: string | null
    railQuestion: ConsoleQuestion | null
    judgingId: string | null
    resolvingId: string | null
    target: string | null
    selectedIds: ReadonlySet<string>
    overrides?: Record<string, boolean>
    videoOf: (id: string) => RemoteVideoTrack | null
    peerControls: RtcPeerControlsMap
    giaiMa: GiaiMaConsole | null
    veDich: VeDichConsole | null
    khoiDong: KhoiDongConsole | null
    selectedPlayerId?: string | null
    keywordQuestionId?: string | null
    voice?: Record<string, { micOn: boolean; deafen: boolean }> | null
}

function applyBuzz(card: CardData, input: RailCardsInput): void {
    if (input.roundId !== "ve-dich" || input.veDich?.buzzerId !== card.id) return
    card.buzzing = true
    card.buzzed = true
    const ms = input.veDich.buzzerMs
    if (ms !== null && ms !== undefined) card.buzzMs = ms
}

function verdictsOf(userId: string, input: RailCardsInput): SeatVerdicts {
    const map: SeatVerdicts = {}
    for (const row of input.answerRows) {
        if (row.userId !== userId) continue
        if (row.verdict === null || row.verdict === undefined) continue
        map[row.questionId] = row.verdict
    }
    return map
}

function heldVerdictsOf(userId: string, input: RailCardsInput): SeatVerdicts | undefined {
    if (input.overrides === undefined) return undefined
    const map: SeatVerdicts = {}
    for (const [key, correct] of Object.entries(input.overrides)) {
        const at = key.lastIndexOf(":")
        if (at < 0 || key.slice(at + 1) !== userId) continue
        map[key.slice(0, at)] = correct ? "CORRECT" : "INCORRECT"
    }
    return map
}

function ringOf(id: string, input: RailCardsInput): CardData["ring"] {
    const ticked = input.judgingId !== null && input.selectedIds.has(id)
    if (input.selectedIds.size > 0) {
        if (ticked) return "selected"
        return undefined
    }
    if (input.roundId === "giai-ma") return undefined
    if (input.selectedPlayerId === id) {
        const engineSubject = input.roundId === "ve-dich"
            && (input.judgingId !== null || input.resolvingId !== null)
        return engineSubject ? "active" : "selected"
    }
    const targetIsLive = (input.judgingId ?? input.resolvingId) !== null
    if (input.target === id && targetIsLive) return "selected"
    return undefined
}

function applyAnswer(card: CardData, row: QuestionAnswerRow | undefined, input: RailCardsInput): void {
    if (input.railVariant !== "answers" || !input.railQ) return
    let answer = "—"
    if (row) answer = valueText(row, input.railQuestion)
    card.answer = answer
    card.answeredMs = row?.answeredMs ?? null
}

function applyGiaiMa(card: CardData, input: RailCardsInput): void {
    if (input.roundId !== "giai-ma" || !input.giaiMa) return
    const player = input.giaiMa.players.find((p) => p.id === card.id)
    if (player?.eliminated) card.dimmed = true
}

function applyTurnIcon(card: CardData, input: RailCardsInput): void {
    if (input.roundId !== "ve-dich") return
    const veDich = input.veDich
    if (!veDich) return
    const staged = veDich.stagedPower
    if (staged) {
        if (staged.power === "STAR" && veDich.turnPlayerId === card.id) card.icon = "star"
        return
    }
    if (veDich.power === "STAR" && veDich.answererId === card.id) card.icon = "star"
}

function applyKeyword(card: CardData, row: QuestionAnswerRow | undefined): void {
    if (!row || row.value === null) return
    const text = row.value.text
    if (typeof text !== "string" || text === "") return
    card.answer = text
    card.answeredMs = row.answeredMs ?? null
}

export function railCardsOf(input: RailCardsInput): CardData[] {
    const rowsFor = (userId: string): QuestionAnswerRow | undefined => {
        const pool = input.railQ
            ? input.rows.filter((row) => row.questionId === input.railQ)
            : input.rows
        const mine = pool.filter((row) => row.userId === userId)
        return mine.length > 0 ? mine[mine.length - 1] : undefined
    }
    const keywordRowFor = (userId: string): QuestionAnswerRow | undefined => {
        if (!input.keywordQuestionId) return undefined
        const mine = input.answerRows.filter(
            (row) => row.questionId === input.keywordQuestionId && row.userId === userId,
        )
        return mine.length > 0 ? mine[mine.length - 1] : undefined
    }

    const cards = input.table.map((seat): CardData => {
        const card: CardData = {
            id: seat.id,
            name: seat.displayName,
            points: seat.points,
            verdicts: verdictsOf(seat.id, input),
            heldVerdicts: input.roundId === "but-pha" ? heldVerdictsOf(seat.id, input) : undefined,
            ring: ringOf(seat.id, input),
            video: input.videoOf(seat.id),
        }
        const controls = input.peerControls.get(seat.id)
        if (controls) {
            card.micOn = controls.isMicOn
            card.audioMuted = controls.isAudioMuted
        }
        const voice = input.voice?.[seat.id]
        if (voice) {
            card.micOn = voice.micOn
            card.audioMuted = voice.deafen
        }
        applyAnswer(card, rowsFor(seat.id), input)
        applyGiaiMa(card, input)
        applyTurnIcon(card, input)
        applyBuzz(card, input)
        if (input.roundId === "giai-ma") {
            const kRow = keywordRowFor(seat.id)
            applyKeyword(card, kRow)
            const player = input.giaiMa?.players.find((p) => p.id === seat.id)
            if (player?.keywordLocked) {
                card.keywordSubmitted = true
                const text = typeof card.answer === "string" ? card.answer : ""
                card.badge = { text: text === "" ? "Đã nộp" : text, tone: "primary" }
            }
        }
        return card
    })

    return cards
}
