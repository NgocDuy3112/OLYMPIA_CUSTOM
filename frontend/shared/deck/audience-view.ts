import { useCountdown, type ServerClock } from "@shared/lib/clock"
import type { PlayerCtx, PlayerView } from "./types"

/** What the LED reads: the player view minus the seat-specific `me` block. */
export interface AudienceRead extends Omit<PlayerView, "me"> {
    roundEnded: boolean
}

const noop = () => {}

/**
 * The LED has no clock handshake: spectate deadlines are absolute server times,
 * so the local clock is the only reference and the skew stays zero.
 */
const AUDIENCE_CLOCK: ServerClock = { sync: noop, skew: () => 0 }

export interface AudienceRemaining {
    remaining: number
    oralRemaining: number
}

/** The audience ticks its own countdown; refetching only refreshes the view. */
export function useAudienceCtx(view: PlayerView, clock: ServerClock = AUDIENCE_CLOCK): PlayerCtx {
    const remaining = useCountdown(view.open[0]?.deadlineAt ?? null, clock)
    const oralRemaining = useCountdown(view.oral?.deadlineAt ?? null, clock)
    return audienceCtx(view, { remaining, oralRemaining }, clock)
}

/** The console view the feed used to be wrapped in: `{ projection, roundEnded }`. */
interface ConsoleEnvelope {
    projection?: unknown
    roundEnded?: boolean
}

/**
 * The LED reads a player view. A reader can still hand over the envelope that view used to
 * sit inside — a server older than the flat feed, or a frame cached from one — so it is
 * unwrapped here, once, instead of every screen below dereferencing `open[0]` on nothing.
 * Nothing is invented: a payload that is neither shape says so in words a operator can act
 * on, rather than dying as "cannot read properties of undefined".
 */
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
