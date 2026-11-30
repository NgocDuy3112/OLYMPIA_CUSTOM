import { useEffect, useRef, useState } from "react";
import {
  ConsoleStage,
  QuestionCard,
  QuestionChips,
  Rail,
  Timer,
} from "@/components/stage/deck";
import { backToLobbyAction, verdictActions } from "@/components/stage/actions";
import { actionSignalsOf } from "@/console/lib/action-signals";
import type { LiveAction } from "@/lib/live-actions";
import { COPY } from "@shared/deck/copy";
import { turnChipHint, turnChipsOf } from "@shared/deck/ve-dich-board";
import { timerRemainingOf } from "@shared/lib/clock";
import { capsOf, type VeDichRiengCtx } from "./stage";

export type { VeDichRiengCtx } from "./stage";

export function VeDichRiengAOCController({ ctx }: { ctx: VeDichRiengCtx }) {
  const { v, remaining, baseCards, consoleVeDich, flash } = ctx;
  const projection = v.projection;
  const caps = capsOf(projection);

  const openNow = projection.open[0] ?? null;
  const boardCells = projection.board ?? [];
  // The strip keeps all three of the turn's questions visible.
  const turnChips = turnChipsOf({
    turnQuestions: consoleVeDich?.turnQuestions ?? null,
    turnValues: consoleVeDich?.turnValues ?? null,
    board: boardCells,
    openId: openNow?.questionId ?? null,
  });
  const revealed = consoleVeDich?.revealed ?? false;
  const timerRemaining = timerRemainingOf(openNow, remaining);
  const clockSpent = timerRemaining === null || timerRemaining <= 0;

  const [assignArmed, setAssignArmed] = useState(false);
  const armed = assignArmed && caps.canStorePower;
  const turnPlayerId = consoleVeDich?.turnPlayerId ?? null;
  const pendingQuestionId = consoleVeDich?.pendingQuestionId ?? null;
  const turnPowers = consoleVeDich?.powersLeft;
  const hasPower = turnPowers === undefined || turnPowers.length > 0;
  const declarePower = (power: "STAR" | "ASSIGN" | null, targetId?: string) => {
    const playerId = consoleVeDich?.turnPlayerId;
    if (!playerId) return;
    ctx.send({ kind: "ve-dich.declarePower", playerId, power, targetId });
    setAssignArmed(false);
  };
  let stageStar: (() => void) | undefined;
  if (caps.canStorePower) stageStar = () => declarePower("STAR");
  let toggleAssign: (() => void) | undefined;
  if (caps.canStorePower) toggleAssign = () => setAssignArmed((was) => !was);
  let starSpent = false;
  if (!hasPower) starSpent = true;
  let starContent: string | undefined;
  if (starSpent) starContent = "đã chốt";

  const railSelect = (id: string) => {
    if (armed) {
      declarePower("ASSIGN", id);
      return;
    }
    ctx.toggleSelect(id);
  };

  // §7.4: a duel nobody answered settles itself when its question clock runs out — the
  // engine pays the nobody-buzzed row and takes the question off the board. The console
  // presses the close it would have pressed anyway, so the turn never sits on a question
  // with nobody left to grade. The ref keeps it to one press per question, StrictMode or not.
  const duelOpen = consoleVeDich?.assignedToId != null && consoleVeDich?.buzzerId == null;
  const duelSpent =
    timerRemaining !== null && timerRemaining <= 0 && openNow !== null;
  const settledQuestion = useRef<string | null>(null);
  const sendAction = ctx.send;
  useEffect(() => {
    if (!duelOpen || !duelSpent || openNow === null) return;
    if (settledQuestion.current === openNow.questionId) return;
    settledQuestion.current = openNow.questionId;
    sendAction({ kind: "ve-dich.closeQuestion" });
  }, [duelOpen, duelSpent, openNow, sendAction]);

  let startClock: (() => void) | undefined = undefined;
  let startClockTitle: string | undefined = undefined;
  if (caps.canStartClock) {
    startClock = () => ctx.send({ kind: "ve-dich.startClock" });
    // In a duel the clock press is also what opens the bell for the two duelists, so
    // the press says so instead of leaving the operator looking for "Mở chuông".
    if (consoleVeDich?.assignedToId != null)
      startClockTitle = "Đồng hồ câu chạy và chuông mở cho hai người đối kháng";
  }

  // A bell that does nothing is not an answer the operator should have to guess at:
  // every inert state names its own reason (rules §7.4 — the window opens only once
  // the question's clock has run out, and a duel's window is the question clock).
  let openBuzz: (() => void) | undefined = undefined;
  let openBuzzTitle: string | undefined = undefined;
  if (caps.canOpenBuzz) {
    if (clockSpent)
      openBuzz = () => ctx.send({ kind: "ve-dich.closeCurrentAnswer" });
    else openBuzzTitle = "Chờ hết đồng hồ câu";
  } else if (openNow === null) openBuzzTitle = "Mở câu hỏi trước";
  else if (consoleVeDich?.assignedToId != null)
    openBuzzTitle = "Câu đối kháng: chuông mở khi bấm Đếm giờ";
  else if (consoleVeDich?.openStage === "buzz") openBuzzTitle = "Chuông đã mở";
  else openBuzzTitle = "Bấm Đếm giờ trước";
  let clearPicks: (() => void) | undefined = undefined;
  if (caps.canOpenQuestion && pendingQuestionId !== null) {
    clearPicks = () => {
      const playerId = consoleVeDich?.turnPlayerId;
      if (!playerId) return;
      ctx.send({ kind: "ve-dich.pickBatch", playerId, questionIds: [] });
    };
  }
  let endTurn: (() => void) | undefined = undefined;
  let endTurnTitle: string | undefined = undefined;
  if (caps.canEndTurn) endTurn = () => ctx.hetLuot();
  else if (openNow !== null)
    endTurnTitle = "Đóng câu đang mở trước khi hết lượt";
  else endTurnTitle = "Còn câu chưa chốt trong lượt này";

  // Closing the question is the operator's promise that it has been played out —
  // the engine checks the same three things, so the button says which one is missing.
  let closeQuestion: (() => void) | undefined = undefined;
  let closeQuestionTitle: string | undefined = undefined;
  if (caps.canCloseQuestion)
    closeQuestion = () => ctx.send({ kind: "ve-dich.closeQuestion" });
  else if (openNow === null) closeQuestionTitle = "Mở câu hỏi trước";
  else if (!revealed) closeQuestionTitle = "Hiện câu hỏi trước";
  else if (!consoleVeDich?.clockStarted) closeQuestionTitle = "Bấm Đếm giờ trước";
  else if (consoleVeDich?.openStage === "current")
    closeQuestionTitle = "Chốt trả lời (Mở chuông) trước";
  else closeQuestionTitle = "Chấm đủ các thí sinh của câu trước";

  // The operator names the seat on the rail, then presses a verdict. A press is the
  // verdict itself: the engine books the points at once, and pressing the other way
  // flips it (that is the undo — there is no "Bỏ chấm" to clear a paid question).
  let railCards = baseCards;
  if (armed && turnPlayerId !== null) {
    railCards = baseCards.filter((card) => card.id !== turnPlayerId);
  }
  let cards = railCards;
  if (ctx.selectedIds.size > 0) {
    cards = railCards.map((card) => {
      if (!ctx.selectedIds.has(card.id)) return card;
      return { ...card, ring: "selected" as const };
    });
  }

  return (
    <ConsoleStage
      rail={
        <Rail
          cards={cards}
          onSelect={railSelect}
          onScoreClick={ctx.openRegrade}
          selectHint={armed}
        />
      }
      actions={[
        {
          label: COPY.startClock,
          onClick: startClock,
          title: startClockTitle,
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
          label: "Đóng câu",
          onClick: closeQuestion,
          title: closeQuestionTitle,
        },
        {
          label: "Chọn lại",
          onClick: clearPicks,
        },
        { label: COPY.endTurn, onClick: endTurn, title: endTurnTitle },
        backToLobbyAction(ctx.backToLobby),
      ]}
      flash={flash}
      actionSignals={actionSignalsOf(ctx.v)}
    >
      <QuestionCard
        round="Về đích"
        mode="Lượt cá nhân"
        right={
          <span className="flex items-center gap-[1.2cqw]">
            <QuestionChips
              chips={turnChips.map((chip) => {
                const isOpen = chip.where === "open";
                let clickable = false;
                if (isOpen) clickable = caps.canReveal;
                else if (chip.where === "waiting")
                  clickable = caps.canOpenQuestion || caps.canSwitchQuestion;
                return {
                  id: chip.questionId,
                  label: String(chip.value),
                  active: isOpen,
                  clickable,
                  title: turnChipHint(chip.where, chip.value),
                };
              })}
              onSelect={(id: string) => {
                const actions: LiveAction[] = [];
                if (openNow === null) {
                  setAssignArmed(false);
                  actions.push({
                    kind: "ve-dich.openQuestion",
                    questionId: id,
                  });
                } else if (id !== openNow.questionId) {
                  actions.push({
                    kind: "ve-dich.switchQuestion",
                    questionId: id,
                  });
                }
                if (!revealed) actions.push({ kind: "ve-dich.reveal" });
                if (actions.length > 0) void ctx.sendChain(actions);
              }}
            />
            <Timer remaining={timerRemaining} />
          </span>
        }
        question={openNow?.question?.questionText ?? ""}
        media={openNow?.question?.media ?? null}
      />
    </ConsoleStage>
  );
}
