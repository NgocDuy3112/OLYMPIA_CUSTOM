import { useState, type ReactNode } from "react"
import { ConsoleStage, QuestionCard, QuestionChips, Rail, Timer } from "@/components/stage/deck"
import { backToLobbyAction, verdictActions } from "@/components/stage/actions"
import { veDichVerdictSeatsOf } from "@/console/lib/judging"
import type { LiveAction } from "@/lib/live-actions"
import { COPY } from "@shared/deck/copy"
import { TYPE, pt } from "@shared/deck/geometry"
import { turnChipHint, turnChipsOf } from "@shared/deck/ve-dich-board"
import { timerRemainingOf } from "@shared/lib/clock"
import { capsOf, type VeDichRiengCtx } from "./stage"

export type { VeDichRiengCtx } from "./stage"

export function VeDichRiengAOCController({ ctx }: { ctx: VeDichRiengCtx }) {
    const { v, remaining, baseCards, consoleVeDich, flash } = ctx
    const projection = v.projection
    const caps = capsOf(projection)

    const openNow = projection.open[0] ?? null
    const boardCells = projection.board ?? []
    // The strip keeps all three of the turn's questions visible.
    const turnChips = turnChipsOf({
        turnQuestions: consoleVeDich?.turnQuestions ?? null,
        turnValues: consoleVeDich?.turnValues ?? null,
        board: boardCells,
        openId: openNow?.questionId ?? null,
    })
    const revealed = consoleVeDich?.revealed ?? false
    const qid = openNow ? openNow.questionId : ""
    const timerRemaining = timerRemainingOf(openNow, remaining)
    const clockSpent = timerRemaining === null || timerRemaining <= 0
    const buzzerId = consoleVeDich?.buzzerId ?? null
    const buzzerUngraded = buzzerId !== null && ctx.verdictOf(qid, buzzerId) === null

    const [assignArmed, setAssignArmed] = useState(false)
    const armed = assignArmed && caps.canStorePower
    const turnPlayerId = consoleVeDich?.turnPlayerId ?? null
    const pendingQuestionId = consoleVeDich?.pendingQuestionId ?? null
    const turnPowers = consoleVeDich?.powersLeft
    const hasPower = turnPowers === undefined || turnPowers.length > 0
    const declarePower = (power: "STAR" | "ASSIGN" | null, targetId?: string) => {
        const playerId = consoleVeDich?.turnPlayerId
        if (!playerId) return
        ctx.send({ kind: "ve-dich.declarePower", playerId, power, targetId })
        setAssignArmed(false)
    }
    let stageStar: (() => void) | undefined
    if (caps.canStorePower) stageStar = () => declarePower("STAR")
    let toggleAssign: (() => void) | undefined
    if (caps.canStorePower) toggleAssign = () => setAssignArmed((was) => !was)
    let starSpent = false
    if (!hasPower) starSpent = true
    let starContent: string | undefined
    if (starSpent) starContent = "đã chốt"

    const railSelect = (id: string) => {
        if (armed) {
            declarePower("ASSIGN", id)
            return
        }
        ctx.toggleSelect(id)
    }

    let startClock: (() => void) | undefined = undefined
    if (caps.canStartClock) startClock = () => ctx.send({ kind: "ve-dich.startClock" })

    // A bell that does nothing is not an answer the operator should have to guess at:
    // every inert state names its own reason (rules §7.4 — the window opens only once
    // the question's clock has run out, and a duel's window is the question clock).
    let openBuzz: (() => void) | undefined = undefined
    let openBuzzTitle: string | undefined = undefined
    if (caps.canOpenBuzz) {
        if (clockSpent) openBuzz = () => ctx.send({ kind: "ve-dich.closeCurrentAnswer" })
        else openBuzzTitle = "Chờ hết đồng hồ câu"
    } else if (openNow === null) openBuzzTitle = "Mở câu hỏi trước"
    else if (consoleVeDich?.assignedToId != null) openBuzzTitle = "Câu đối kháng: chuông mở theo đồng hồ câu"
    else if (consoleVeDich?.openStage === "buzz") openBuzzTitle = "Chuông đã mở"
    else openBuzzTitle = "Bấm Đếm giờ trước"
    let clearPicks: (() => void) | undefined = undefined
    if (caps.canOpenQuestion && pendingQuestionId !== null) {
        clearPicks = () => {
            const playerId = consoleVeDich?.turnPlayerId
            if (!playerId) return
            ctx.send({ kind: "ve-dich.pickBatch", playerId, questionIds: [] })
        }
    }
    let endTurn: (() => void) | undefined = undefined
    if (!buzzerUngraded && caps.canResolve) endTurn = () => ctx.hetLuot()

    // A press leaves no mark on the card, so the strip names the seats of the turn
    // and the verdict the console holds for each one. Without it the operator cannot
    // tell which seat a press landed on, or that a seat is still owed a verdict.
    const seats = veDichVerdictSeatsOf(consoleVeDich)
    const gradedCount = seats.filter((seat) => ctx.verdictOf(qid, seat) !== null).length
    let undo: (() => void) | undefined = undefined
    if (gradedCount > 0) undo = ctx.clearVerdict

    let tally: ReactNode = null
    if (openNow !== null) {
        const chips = seats.map((seat) => {
            const verdict = ctx.verdictOf(qid, seat)
            const name = baseCards.find((card) => card.id === seat)?.name ?? seat
            let mark = "·"
            let label = "chưa chấm"
            if (verdict === "CORRECT") {
                mark = "✓"
                label = "đúng"
            }
            if (verdict === "INCORRECT") {
                mark = "✗"
                label = "sai"
            }
            return (
                <span key={seat} className="whitespace-nowrap font-sans">
                    <span className="text-foreground">{name}</span> <span aria-label={label}>{mark}</span>
                </span>
            )
        })
        let note = `còn ${seats.length - gradedCount} chỗ`
        if (seats.length === 0) note = "chưa có ai bấm chuông"
        else if (gradedCount === seats.length) note = "sẵn sàng chốt"
        tally = (
            <div
                role="status"
                aria-live="polite"
                className="flex min-w-0 flex-wrap items-center gap-[1cqw] text-muted-foreground"
                style={{ fontSize: pt(TYPE.micro) }}
            >
                {chips}
                <span>{note}</span>
            </div>
        )
    }

    let railCards = baseCards
    if (armed && turnPlayerId !== null) {
        railCards = baseCards.filter((card) => card.id !== turnPlayerId)
    }
    let cards = railCards
    if (ctx.selectedIds.size > 0) {
        cards = railCards.map((card) => {
            if (!ctx.selectedIds.has(card.id)) return card
            return { ...card, ring: "selected" as const }
        })
    }

    return (
        <ConsoleStage
            rail={<Rail cards={cards} onSelect={railSelect} onScoreClick={ctx.openRegrade} selectHint={armed} />}
            actions={[
                {
                    label: COPY.startClock,
                    onClick: startClock,
                },
                {
                    label: COPY.powerStar,
                    onClick: stageStar,
                    content: starContent,
                    muted: !caps.canStorePower,
                },
                {
                    label: COPY.powerAssign,
                    onClick: toggleAssign,
                    muted: !caps.canStorePower,
                },
                {
                    label: "Mở chuông",
                    onClick: openBuzz,
                    title: openBuzzTitle,
                },
                ...verdictActions({ onVerdict: ctx.setVerdict }),
                {
                    label: "Bỏ chấm",
                    onClick: undo,
                },
                {
                    label: "Chọn lại",
                    onClick: clearPicks,
                },
                { label: COPY.endTurn, onClick: endTurn },
                backToLobbyAction(ctx.backToLobby),
            ]}
            bar={tally}
            flash={flash}
        >
            <QuestionCard
                round="Về đích"
                mode="Lượt cá nhân"
                right={
                    <span className="flex items-center gap-[1.2cqw]">
                        <QuestionChips
                            chips={turnChips.map((chip) => {
                                const isOpen = chip.where === "open"
                                let clickable = false
                                if (isOpen) clickable = caps.canReveal
                                else if (chip.where === "waiting") clickable = caps.canOpenQuestion || caps.canSwitchQuestion
                                return {
                                    id: chip.questionId,
                                    label: String(chip.value),
                                    active: isOpen,
                                    clickable,
                                    title: turnChipHint(chip.where, chip.value),
                                }
                            })}
                            onSelect={(id: string) => {
                                const actions: LiveAction[] = []
                                if (openNow === null) {
                                    setAssignArmed(false)
                                    actions.push({ kind: "ve-dich.openQuestion", questionId: id })
                                } else if (id !== openNow.questionId) {
                                    actions.push({ kind: "ve-dich.switchQuestion", questionId: id })
                                }
                                if (!revealed) actions.push({ kind: "ve-dich.reveal" })
                                if (actions.length > 0) void ctx.sendChain(actions)
                            }}
                        />
                        <Timer remaining={timerRemaining} />
                    </span>
                }
                question={openNow?.question?.questionText ?? ""}
                media={openNow?.question?.media ?? null}
            />
        </ConsoleStage>
    )
}
