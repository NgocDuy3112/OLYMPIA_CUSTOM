import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { ConsoleStage } from "@/components/stage/screen"
import { ConsoleControlContext } from "@/console/control-context"
import type { ConsoleControl } from "@/console/use-console-model"
import type { StripItem } from "@shared/deck/stage"
import { renderWithProviders } from "../helpers/render"

// The shared renderRound helper mounts no ConsoleControlContext, so the blocked
// strip gets its own tree here instead of a new prop on that helper.
const lub = vi.fn()
const mo = vi.fn()
const ACTIONS: StripItem[] = [
    { label: "Mở câu", onClick: mo },
    { label: "Chốt lượt", onClick: lub },
]

function controlOf(blocked: boolean): ConsoleControl {
    return {
        matchId: "m1",
        blocked,
        holding: !blocked,
        controllerName: blocked ? "Operator" : null,
        controllerAnswering: blocked,
        takeover: vi.fn(),
    }
}

const LOG_ROUTE = {
    "GET /portal/matches/m1/audit-log?limit=50": { body: { items: [], hasMore: false } },
}

function renderStrip(control?: ConsoleControl) {
    const stage = <ConsoleStage actions={ACTIONS} flash={null}>nội dung</ConsoleStage>
    if (!control) return render(stage)
    return renderWithProviders(
        <ConsoleControlContext.Provider value={control}>{stage}</ConsoleControlContext.Provider>,
        { routes: LOG_ROUTE }
    )
}

describe("ConsoleStage — strip while another operator holds the console", () => {
    it("turns every strip action into a plain slot", () => {
        renderStrip(controlOf(true))

        expect(screen.queryByRole("button", { name: "Mở câu" })).toBeNull()
        expect(screen.queryByRole("button", { name: "Chốt lượt" })).toBeNull()
        expect(screen.getByText("Mở câu")).toBeInTheDocument()
        expect(screen.getByText("Chốt lượt")).toBeInTheDocument()
    })

    it("swallows the click instead of running the action", async () => {
        const user = userEvent.setup()
        renderStrip(controlOf(true))

        await user.click(screen.getByText("Mở câu"))

        expect(mo).not.toHaveBeenCalled()
        expect(lub).not.toHaveBeenCalled()
    })

    it("keeps the actions pressable for the operator who holds the console", async () => {
        const user = userEvent.setup()
        renderStrip(controlOf(false))

        await user.click(screen.getByRole("button", { name: "Chốt lượt" }))

        expect(lub).toHaveBeenCalledTimes(1)
        expect(mo).not.toHaveBeenCalled()
    })

    it("keeps the actions pressable when no control context is mounted", () => {
        renderStrip()

        expect(screen.getByRole("button", { name: "Mở câu" })).toBeInTheDocument()
        expect(screen.getByRole("button", { name: "Chốt lượt" })).toBeInTheDocument()
    })
})
