import { useCountdown, type ServerClock } from "@shared/lib/clock"
import type { PlayerCtx, PlayerView } from "./types"

export interface AudienceRead extends Omit<PlayerView, "me"> {
    roundEnded: boolean
}

const noop = () => {}

const AUDIENCE_CLOCK: ServerClock = { sync: noop, skew: () => 0 }

export interface AudienceRemaining {
    remaining: number
    oralRemaining: number
}

export function useAudienceCtx(view: PlayerView, clock: ServerClock = AUDIENCE_CLOCK): PlayerCtx {
    const remaining = useCountdown(view.open[0]?.deadlineAt ?? null, clock)
    const oralRemaining = useCountdown(view.oral?.deadlineAt ?? null, clock)
    return audienceCtx(view, { remaining, oralRemaining }, clock)
}

interface ConsoleEnvelope {
    projection?: unknown
    roundEnded?: boolean
}

export function audienceView(read: AudienceRead | ConsoleEnvelope | null | undefined): PlayerView {
    if (read == null) {
        throw new Error("Màn hình khán giả không nhận được dữ liệu nào từ máy chủ")
    }
    const envelope = read as ConsoleEnvelope
    let view = read as AudienceRead
    if (envelope.projection !== undefined && envelope.projection !== null) {
        view = {
            ...(envelope.projection as object),
            roundEnded: envelope.roundEnded === true,
        } as AudienceRead
    }
    if (!Array.isArray(view.open) || !Array.isArray(view.table)) {
        throw new Error("Màn hình khán giả nhận được khung không phải player view")
    }
    return { ...view, me: { pickedTiles: [], hintVerdicts: {} } }
}

export function audienceCtx(
    view: PlayerView,
    remaining: AudienceRemaining,
    clock: ServerClock = AUDIENCE_CLOCK
): PlayerCtx {
    return {
        v: view,
        stage: view.stage,
        open: view.open,
        remaining: remaining.remaining,
        oralRemaining: remaining.oralRemaining,
        clock,
        myId: null,
        audience: true,
        flash: null,
        nameOf: (id) => view.table.find((row) => row.id === id)?.displayName ?? id,
        s2Q: view.open[0],
        s2Idx: 0,
        pickS2: noop,
        answerBusy: false,
        submitAnswer: noop,
        keywordBusy: false,
        submitKeyword: noop,
        cmdBusy: false,
        command: noop,
    }
}
