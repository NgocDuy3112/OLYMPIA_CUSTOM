import { AudienceLobby } from "./audience-lobby"
import { playerScreenOf } from "./dispatch"
import { Gate } from "./primitives"
import type { PlayerView } from "./types"
import { useAudienceCtx } from "./audience-view"
import type { ServerClock } from "@shared/lib/clock"
import { ButPhaAOCPlayer } from "./screens/ButPhaAOCPlayer"
import { GiaiMaAOCPlayer } from "./screens/GiaiMaAOCPlayer"
import { KhoiDongChungAOCPlayer } from "./screens/KhoiDongChungAOCPlayer"
import { KhoiDongRiengAOCPlayer } from "./screens/KhoiDongRiengAOCPlayer"
import { VeDichChungAOCPlayer } from "./screens/VeDichChungAOCPlayer"
import { VeDichChungPickAOCPlayer } from "./screens/VeDichChungPickAOCPlayer"
import { VeDichRiengPickAOCPlayer } from "./screens/VeDichRiengPickAOCPlayer"
import { VeDichRiengAOCPlayer } from "./screens/VeDichRiengAOCPlayer"

export function AudienceScreen({ view, clock, tournamentId }: {
    view: PlayerView
    clock?: ServerClock
    tournamentId?: string
}) {
    const ctx = useAudienceCtx(view, clock)
    const screen = playerScreenOf(view)

    switch (screen) {
        case "lobby":
            if (tournamentId) return <AudienceLobby tournamentId={tournamentId} matchId={view.matchId} table={view.table} />
            return <Gate title="Chờ lên sân khấu" body="Vòng thi chưa bắt đầu — màn hình tự cập nhật." />
        case "khoi-dong-chung":
            return <KhoiDongChungAOCPlayer ctx={ctx} />
        case "khoi-dong-rieng":
            return <KhoiDongRiengAOCPlayer ctx={ctx} />
        case "giai-ma":
            return <GiaiMaAOCPlayer ctx={ctx} />
        case "but-pha":
            return <ButPhaAOCPlayer ctx={ctx} />
        case "ve-dich-pick":
            if (ctx.stage === "phase2") return <VeDichRiengPickAOCPlayer ctx={ctx} />
            return <VeDichChungPickAOCPlayer ctx={ctx} />
        case "ve-dich-chung":
            return <VeDichChungAOCPlayer ctx={ctx} />
        case "ve-dich-rieng":
            return <VeDichRiengAOCPlayer ctx={ctx} />
        default:
            return <Gate title="Chưa có màn hình" body="Vòng này chưa có giao diện khán giả." />
    }
}
