import { MicOff, VolumeX } from "lucide-react"

export function PlayerVoiceStatus({ name, micMuted, deafened }: {
    name: string
    micMuted?: boolean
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
