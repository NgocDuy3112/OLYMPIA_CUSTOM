import { VolumeX } from "lucide-react"

export function PlayerVoiceStatus({ name, deafened }: {
    name: string
    deafened?: boolean
}) {
    if (deafened !== true) return null

    return (
        <span
            className="pointer-events-none absolute bottom-[0.35cqw] right-[0.35cqw] z-10 flex items-center gap-[0.25cqw] rounded-full bg-black/50 px-[0.35cqw] py-[0.2cqw]"
            aria-label={`${name}: tắt tiếng`}
        >
            <VolumeX className="size-[0.9cqw] text-destructive" aria-hidden />
        </span>
    )
}
