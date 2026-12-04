import { Link, useParams } from "react-router-dom"
import { AudienceScreen } from "@shared/deck/audience"
import { audienceView } from "@shared/deck/audience-view"
import { useServerClock } from "@shared/lib/clock"
import { useStaffAudience } from "@/features/audience/use-staff-audience"

function Notice({ title, body, role }: { title: string; body: string; role: "status" | "alert" }) {
    return (
        <div role={role} className="flex h-dvh items-center justify-center px-5 py-10 text-center">
            <div className="flex max-w-md flex-col gap-3">
                <h1 className="font-display text-2xl font-bold uppercase leading-tight sm:text-3xl">{title}</h1>
                <p className="font-sans text-sm leading-relaxed text-muted-foreground sm:text-base">{body}</p>
                <Link to="/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
                    Về trang giải đấu
                </Link>
            </div>
        </div>
    )
}

/**
 * What the LED shows, for a desk that is only watching. It reads the same view the public
 * audience gets — no answers, no controls — but through a portal session, so a private
 * tournament renders too.
 */
export function AudiencePage() {
    const { tournamentId = "", matchId = "" } = useParams()
    const live = useStaffAudience(tournamentId, matchId)
    const clock = useServerClock()

    if (!tournamentId || !matchId) {
        return <Notice role="alert" title="Thiếu đường dẫn" body="Mở màn hình này từ trang trận đấu." />
    }
    if (live.isPending) {
        return <Notice role="status" title="Đang kết nối" body="Chờ màn hình của sân khấu…" />
    }
    if (live.isError) {
        return (
            <Notice
                role="alert"
                title="Chưa có màn hình"
                body="Trận chưa diễn ra, hoặc bạn không còn quyền xem trận này."
            />
        )
    }

    return (
        <div className="audience relative h-dvh w-full overflow-hidden">
            <AudienceScreen view={audienceView(live.data)} clock={clock} />
        </div>
    )
}
