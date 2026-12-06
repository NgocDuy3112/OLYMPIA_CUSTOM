import { Link, useLocation } from "react-router-dom"
import type { PlayerGate } from "@/lib/player-gate"
import { NOT_LIVE_HINT } from "@/lib/lobby-hint"
import type { PlayerModel } from "@/hooks/use-player-model"
import { StageShell } from "@shared/deck/stage-shell"
import { Lobby } from "@shared/deck/lobby"
import { Gate } from "@shared/deck/player-deck"
import { Card, CardContent } from "@shared/ui/card"
import { loginLink } from "@shared/session"

const actionClass = "rounded-lg bg-primary px-4 py-2 font-sans text-sm font-semibold text-primary-foreground"

function SessionGate({ title, body, next }: { title: string; body: string; next: string }) {
    return (
        <StageShell fullHeight>
            <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-5">
                <Card className="w-full max-w-[30rem]">
                    <CardContent className="flex flex-col gap-5">
                        <div className="flex flex-col gap-1 text-center">
                            <h1 className="font-display text-2xl font-bold uppercase leading-none text-foreground">
                                {title}
                            </h1>
                            <p className="font-sans text-sm text-muted-foreground">{body}</p>
                        </div>
                        <Link to={loginLink(next)} className={`${actionClass} mx-auto`}>
                            Đăng nhập
                        </Link>
                    </CardContent>
                </Card>
            </div>
        </StageShell>
    )
}

export function PlayerGateScreen({ gate, model }: { gate: PlayerGate; model: PlayerModel }) {
    const here = useLocation().pathname

    if (gate === "unauthorized") {
        return (
            <SessionGate
                title="Chưa vào trận"
                body="Phiên thí sinh đã hết hạn — đăng nhập lại để vào ghế."
                next={here}
            />
        )
    }

    if (gate === "not-seated") {
        return (
            <SessionGate
                title="Không còn trong trận"
                body="Ghế của bạn đã bị gỡ khỏi trận này — hoặc bạn đang đăng nhập nhầm tài khoản."
                next={here}
            />
        )
    }

    if (gate === "gone") {
        return (
            <StageShell fullHeight>
                <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-5">
                    <Card className="w-full max-w-[30rem]">
                        <CardContent className="flex flex-col gap-5">
                            <div className="flex flex-col gap-1 text-center">
                                <h1 className="font-display text-2xl font-bold uppercase leading-none text-foreground">
                                    Trận đã bị xoá
                                </h1>
                                <p className="font-sans text-sm text-muted-foreground">
                                    Trận này không còn trong giải — ban điều hành đã xoá nó, điểm và
                                    đáp án của trận cũng không còn.
                                </p>
                            </div>
                            <Link to="/" className={`${actionClass} mx-auto`}>
                                Về trang chủ
                            </Link>
                        </CardContent>
                    </Card>
                </div>
            </StageShell>
        )
    }

    if (gate === "not-live") {
        if (model.lobby.data) {
            return (
                <StageShell>
                    <Lobby
                        data={model.lobby.data}
                        meId={model.myId}
                        hint={NOT_LIVE_HINT}
                    />
                </StageShell>
            )
        }
        return (
            <StageShell>
                <Gate title="Trận chưa bắt đầu" body="Điều hành chưa mở trận — trang tự cập nhật khi trận sang LIVE.">
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <button onClick={model.retry} className={actionClass}>Thử lại</button>
                    </div>
                </Gate>
            </StageShell>
        )
    }

    return (
        <StageShell>
            <Gate title="Đang tải…" body={model.failureMessage ?? "Đọc trạng thái vòng thi"}>
                {model.failureMessage && (
                    <button onClick={model.retry} className={actionClass}>Thử lại</button>
                )}
            </Gate>
        </StageShell>
    )
}
