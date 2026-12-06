import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { Lobby } from "@shared/deck/lobby"
import type { LobbyData } from "@shared/deck/types"

const data: LobbyData = {
    title: "AOC 2",
    label: "Trận 01",
    status: "LIVE",
    roundId: "khoi-dong",
    rounds: [{ id: "khoi-dong", name: "Khởi động", status: "playing" }],
    table: [
        { id: "u1", displayName: "Thành Trung", points: -100, rank: 1 },
        { id: "u2", displayName: "Bảo Lâm", points: 140, rank: 2 },
    ],
    connected: [],
}

describe("the lobby's scores", () => {
    it("are plain numbers for an audience or a player", () => {
        render(<Lobby data={data} />)

        expect(screen.getByText("-100")).toBeInTheDocument()
        expect(screen.queryByRole("button", { name: "Sửa điểm của Thành Trung" })).toBeNull()
    })

    it("open the score correction for the desk that holds the match", async () => {
        const onScoreClick = vi.fn()
        render(<Lobby data={data} onScoreClick={onScoreClick} />)

        await userEvent.click(screen.getByRole("button", { name: "Sửa điểm của Thành Trung" }))
        await userEvent.click(screen.getByRole("button", { name: "Sửa điểm của Bảo Lâm" }))

        expect(onScoreClick).toHaveBeenNthCalledWith(1, "u1")
        expect(onScoreClick).toHaveBeenNthCalledWith(2, "u2")
    })
})
