import { MicOff, VolumeX } from "lucide-react"

/**
 * A seat's voice state, in the bottom-right corner of its card.
 *
 * It says only what is wrong: an open mic and a listening player draw nothing at all,
 * because the rail is a scoreboard and a row of idle icons is noise. The camera icon is
 * gone for good — the video is a LiveKit track the card already shows, and no operator can
 * switch a contestant's camera off from here.
 */
export function PlayerVoiceStatus({ name, micMuted, deafened }: {
    name: string
    /** The seat's microphone is off. */
    micMuted?: boolean
    /** The seat is deafened (their incoming audio is off). */
    deafened?: boolean
}) {
    const mute = micMuted === true
    const deaf = deafened === true
    if (!mute && !deaf) return null

    const reasons: string[] = []
    if (mute) reasons.push("tắt mic")
    if (deaf) reasons.push("tắt tiếng")

    return (
        <span
            className="pointer-events-none absolute bottom-[0.35cqw] right-[0.35cqw] z-10 flex items-center gap-[0.25cqw] rounded-full bg-black/50 px-[0.35cqw] py-[0.2cqw]"
            aria-label={`${name}: ${reasons.join(", ")}`}
        >
            {mute && <MicOff className="size-[0.9cqw] text-destructive" aria-hidden />}
            {deaf && <VolumeX className="size-[0.9cqw] text-destructive" aria-hidden />}
        </span>
    )
}
