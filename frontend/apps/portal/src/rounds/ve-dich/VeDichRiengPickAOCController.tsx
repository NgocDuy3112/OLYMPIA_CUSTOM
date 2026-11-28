import { VeDichPickStage } from "./VeDichPickStage"
import type { VeDichRiengPickCtx } from "./stage"

export type { VeDichRiengPickCtx } from "./stage"

export function VeDichRiengPickAOCController({ ctx }: { ctx: VeDichRiengPickCtx }) {
    return <VeDichPickStage variant="rieng" ctx={ctx} />
}
