/**
 * The ring every flash traces.
 *
 * One path, one stroke, one tone variable — the card mark and the stage cue both
 * draw it, so the whole flash family reads as one gesture.
 */
export function FlashRing() {
    return (
        <svg className="flash-ring" viewBox="0 0 52 52" aria-hidden>
            <circle className="flash-ring-draw" cx="26" cy="26" r="24" />
        </svg>
    )
}
