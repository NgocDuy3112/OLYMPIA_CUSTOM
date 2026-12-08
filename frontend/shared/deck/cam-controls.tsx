import { useSelfCam } from "@shared/lib/rtc"
import { PlayerVoiceStatus } from "./player-voice-status"

export function SelfCamControls() {
    const self = useSelfCam()
    if (!self) return null
    return (
        <PlayerVoiceStatus
            name="Bạn"
            micMuted={!self.micOn}
            deafened={self.deafen}
        />
    )
}
