import { useSelfCam } from "@shared/lib/rtc"
import { PlayerVoiceStatus } from "./player-voice-status"

/**
 * The seat's own voice state, drawn by the same component every other card uses.
 *
 * It used to be a three-icon strip with a camera state nobody could act on; now it says
 * only what is off — a closed mic, a deafened ear — in the card's bottom-right corner.
 */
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
