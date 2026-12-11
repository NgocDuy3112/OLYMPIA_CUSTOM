import type { RemoteVideoTrack } from "livekit-client"
import { expandRoundEntries } from "@/console/navigator-plan"
import type { LobbyData } from "@/lib/live"
import type { RtcPeerControlsMap } from "@shared/lib/rtc"

interface LobbyViewInput {
    lobby: LobbyData
    stagePhase: 1 | 2 | null
    videoOf: (id: string) => RemoteVideoTrack | null
    peerControls: RtcPeerControlsMap
    voice?: Record<string, { micOn: boolean; deafen: boolean }> | null
}

export function lobbyViewOf(input: LobbyViewInput): LobbyData {
    return {
        ...input.lobby,
        currentPhase: input.stagePhase,
        rounds: expandRoundEntries(input.lobby.rounds),
        table: input.lobby.table.map((seat) => {
            const controls = input.peerControls.get(seat.id)
            const row = { ...seat, video: input.videoOf(seat.id) }
            if (!controls) return row
            const voice = input.voice?.[seat.id]
            let micOn = controls.isMicOn
            let audioMuted = controls.isAudioMuted
            if (voice) {
                micOn = voice.micOn
                audioMuted = voice.deafen
            }
            return {
                ...row,
                micOn,
                audioMuted,
                videoHidden: controls.isVideoHidden,
                onToggleMic: () => controls.togglePlayerMic(seat.id),
                onToggleAudio: () => controls.togglePlayerAudio(seat.id),
                onToggleVideo: () => controls.togglePlayerVideo(seat.id),
            }
        }),
    }
}
