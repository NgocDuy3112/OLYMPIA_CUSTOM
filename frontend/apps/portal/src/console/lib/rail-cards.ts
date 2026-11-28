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
import { formatDurationMs } from "@shared/lib/clock"
import type { RtcPeerControlsMap } from "@shared/lib/rtc"

export interface RailCardsInput {
    table: Projection["table"]
    rows: QuestionAnswerRow[]
    roundId: string
    railVariant: "compact" | "answers"
    railQ: string | null
    railQuestion: ConsoleQuestion | null
    judgingId: string | null
    resolvingId: string | null
    target: string | null
    selectedIds: ReadonlySet<string>
    videoOf: (id: string) => RemoteVideoTrack | null
    peerControls: RtcPeerControlsMap
    giaiMa: GiaiMaConsole | null
    veDich: VeDichConsole | null
    khoiDong: KhoiDongConsole | null
    selectedPlayerId?: string | null
    keywordQuestionId?: string | null
    /**
     * The verdict the console holds for a seat on the question being judged. Về
     * đích grades from the strip and writes nothing back to the wire until the
     * turn resolves, so without this the rail shows no trace of a press at all.
     */
    verdictOf?: (questionId: string, userId: string) => "CORRECT" | "INCORRECT" | null
}

function applyBuzz(card: CardData, input: RailCardsInput): void {
    if (input.roundId !== "ve-dich" || input.veDich?.buzzerId !== card.id) return
    card.buzzing = true
    card.answer = "Đã bấm chuông"
    const ms = input.veDich.buzzerMs
    if (ms !== null && ms !== undefined) card.value = formatDurationMs(ms)
}

function ringOf(id: string, input: RailCardsInput): CardData["ring"] {
    const ticked = input.judgingId !== null && input.selectedIds.has(id)
    if (input.selectedIds.size > 0) {
        if (ticked) return "selected"
        return undefined
    }
    if (input.roundId === "giai-ma") return undefined
    if (input.selectedPlayerId === id) return "selected"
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
        if (staged.power === "STAR") {
            if (veDich.turnPlayerId === card.id) card.icon = "star"
        }
        if (staged.power === "ASSIGN") {
            if (veDich.turnPlayerId === card.id) card.icon = "swords"
        }
        return
    }
    if (veDich.power === "STAR") {
        if (veDich.answererId === card.id) card.icon = "star"
    }
    if (veDich.power === "ASSIGN") {
        if (veDich.answererId === card.id) card.icon = "swords"
        if (veDich.assignedToId === card.id) card.icon = "swords"
    }
}

function applyKeyword(card: CardData, row: QuestionAnswerRow | undefined): void {
    if (!row || row.value === null) return
    const text = row.value.text
    if (typeof text !== "string" || text === "") return
    card.answer = text
    card.answeredMs = row.answeredMs ?? null
    card.badge = { text: "TỪ KHOÁ", tone: "primary" }
}

function applyVerdict(card: CardData, input: RailCardsInput): void {
    if (input.roundId !== "ve-dich" || input.railQ === null || !input.verdictOf) return
    const verdict = input.verdictOf(input.railQ, card.id)
    if (verdict === "CORRECT") card.badge = { text: "ĐÚNG", tone: "emerald" }
    if (verdict === "INCORRECT") card.badge = { text: "SAI", tone: "amber" }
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
        const mine = input.rows.filter(
            (row) => row.questionId === input.keywordQuestionId && row.userId === userId,
        )
        return mine.length > 0 ? mine[mine.length - 1] : undefined
    }

    const cards = input.table.map((seat): CardData => {
        const card: CardData = {
            id: seat.id,
            name: seat.displayName,
            points: seat.points,
            ring: ringOf(seat.id, input),
            video: input.videoOf(seat.id),
        }
        const controls = input.peerControls.get(seat.id)
        if (controls) {
            card.micOn = controls.isMicOn
            card.audioMuted = controls.isAudioMuted
            card.videoHidden = controls.isVideoHidden
            card.onToggleAudio = () => controls.togglePlayerAudio(seat.id)
            card.onToggleVideo = () => controls.togglePlayerVideo(seat.id)
            card.onToggleMic = () => controls.togglePlayerMic(seat.id)
        }
        applyAnswer(card, rowsFor(seat.id), input)
        applyVerdict(card, input)
        applyGiaiMa(card, input)
        applyTurnIcon(card, input)
        applyBuzz(card, input)
        if (input.roundId === "giai-ma") {
            const kRow = keywordRowFor(seat.id)
            applyKeyword(card, kRow)
            const player = input.giaiMa?.players.find((p) => p.id === seat.id)
            if (player?.keywordLocked) {
                const text = typeof kRow?.value?.text === "string" && kRow.value.text !== ""
                    ? kRow.value.text
                    : "TỪ KHOÁ"
                card.badge = { text, tone: "primary" }
            }
        }
        return card
    })

    return cards
}
