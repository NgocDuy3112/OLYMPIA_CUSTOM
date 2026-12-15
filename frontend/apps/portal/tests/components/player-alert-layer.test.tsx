import { act, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { PlayerAlertLayer } from "@/components/stage/player-alert-layer"
import { emitPlayerAlert } from "@shared/http/player-alert"
import { renderWithProviders } from "../helpers/render"

describe("PlayerAlertLayer", () => {
    it("shows who lost the tab, in Vietnamese, and ignores malformed frames", async () => {
        renderWithProviders(<PlayerAlertLayer />)

        expect(screen.queryByRole("alert")).toBeNull()

        act(() => {
            emitPlayerAlert({
                userId: "u1",
                name: "An",
                kind: "visibility",
                state: "hidden",
                at: "2026-11-26T12:00:03.000Z",
                questionId: null,
            })
            emitPlayerAlert({ name: 42 })
        })

        const alert = await screen.findByRole("alert")
        expect(alert).toHaveTextContent("An")
        expect(alert).toHaveTextContent("chuyển tab khỏi trang thi")
        expect(screen.getAllByRole("alert")).toHaveLength(1)
    })

    it("names a dropped socket and its recovery differently", async () => {
        renderWithProviders(<PlayerAlertLayer />)

        act(() => {
            emitPlayerAlert({
                userId: "u2",
                name: "Bình",
                kind: "ws_close",
                state: null,
                at: "2026-11-26T12:00:04.000Z",
                questionId: null,
            })
            emitPlayerAlert({
                userId: "u2",
                name: "Bình",
                kind: "ws_open",
                state: null,
                at: "2026-11-26T12:00:09.000Z",
                questionId: null,
            })
        })

        const alerts = await screen.findAllByRole("alert")
        expect(alerts.map((node) => node.textContent).join(" | ")).toContain("mất kết nối với máy thi")
        expect(alerts.map((node) => node.textContent).join(" | ")).toContain("đã kết nối lại")
    })
})
