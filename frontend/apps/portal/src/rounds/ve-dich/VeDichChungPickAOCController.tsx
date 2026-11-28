import { VeDichPickStage } from "./VeDichPickStage"
import type { VeDichChungPickCtx } from "./stage"

export type { VeDichChungPickCtx } from "./stage"

export function VeDichChungPickAOCController({ ctx }: { ctx: VeDichChungPickCtx }) {
    return <VeDichPickStage variant="chung" ctx={ctx} />
}
