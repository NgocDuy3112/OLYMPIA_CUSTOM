import { useEffect } from "react"
import { BrowserRouter, Outlet, Route, Routes, useLocation, useParams, useOutletContext } from "react-router-dom"
import { AppShell } from "@/components/layout/AppShell"
import { NotFoundPage } from "@/pages/NotFoundPage"
import { AudienceRoute } from "@/pages/AudienceRoute"
import { PrivacyPage } from "@shared/privacy/PrivacyPage"
import { PlayerShell } from "@/components/player-shell"
import { ApiError } from "@shared/lib/api"
import { requiredEnv } from "@shared/results/links"
import { SelfBroadcastContext, useSelfBroadcast } from "@shared/lib/rtc"
import { useSchedule, useTournament, type TournamentDetail } from "@shared/results/api"
import { IconField } from "@shared/decors/icon-field"
import { GlowWash } from "@shared/decors/glow-wash"
import { ErrorBoundary } from "@shared/lib/error-boundary"
import { ErrorPanel, PageLoading } from "@shared/ui/state"
import { SfxUnlockBar } from "@shared/ui/sfx-unlock-bar"
import { ChangePasswordPage } from "@shared/results/ChangePasswordPage"

interface TournamentContext { tournament: TournamentDetail }

function isNotFound(error: unknown): boolean {
    return error instanceof ApiError && error.status === 404
}

function TournamentLayout() {
    const { tournamentId } = useParams()
    const query = useTournament(tournamentId ?? "")

    if (query.isPending) return <PageLoading />
    if (query.error) {
        if (isNotFound(query.error)) return <NotFoundPage />
        return <ErrorPanel
                title="Không tải được dữ liệu giải đấu"
                message="Kết nối tới máy chủ thất bại. Vui lòng thử lại."
                onRetry={() => void query.refetch()}
            />
    }

    return <Outlet context={{ tournament: query.data }} />
}

function MatchRoute() {
    const { tournament } = useOutletContext<TournamentContext>()
    const { id } = useParams()
    const schedule = useSchedule(tournament.id)
    const selfCam = useSelfBroadcast(id ?? "")

    if (schedule.isPending) return <PageLoading />
    if (schedule.error) return <ErrorPanel
                title="Không tải được dữ liệu giải đấu"
                message="Kết nối tới máy chủ thất bại. Vui lòng thử lại."
                onRetry={() => void schedule.refetch()}
            />

    const row = schedule.data.items.find((m) => m.id === id)
    if (!row) return <NotFoundPage />

    return (
        <SelfBroadcastContext.Provider value={selfCam}>
            <PlayerShell matchId={row.id} />
        </SelfBroadcastContext.Provider>
    )
}

function RootRedirect() {
    useEffect(() => {
        window.location.replace(`${requiredEnv("VITE_RESULTS_BASE_URL")}/`)
    }, [])
    return null
}

// The login pages live on the results host — it owns /login and the Google entry
// point. This host only forwards there, carrying where the player was as ?next=, so
// signing in drops them back on this match instead of the results home. Without
// this route the "Đăng nhập" door on the session gates fell into the 404 page.
function LoginRedirect() {
    const location = useLocation()
    useEffect(() => {
        const next = encodeURIComponent(location.pathname + location.search)
        window.location.replace(`${requiredEnv("VITE_RESULTS_BASE_URL")}/login?next=${next}`)
    }, [location])
    return null
}

function App() {
    return (
        <ErrorBoundary scope="gameplay">
            <IconField />
            <GlowWash />
            <SfxUnlockBar />
            <div className="relative z-10">
            <BrowserRouter>
            <Routes>
                {/* The LED surface stands alone: no player chrome, no session gate. */}
                <Route
                    path="/tournaments/:tournamentId/matches/:matchId/audience"
                    element={<AudienceRoute />}
                />

                <Route element={<AppShell />}>
                    <Route path="/" element={<RootRedirect />} />
                    <Route path="/tournaments/:tournamentId" element={<TournamentLayout />}>
                        <Route path="matches/:id" element={<MatchRoute />} />
                    </Route>
                    <Route path="/privacy" element={<PrivacyPage />} />
                    <Route path="/password" element={<ChangePasswordPage />} />
                    <Route path="/login" element={<LoginRedirect />} />

                    <Route path="*" element={<NotFoundPage />} />
                </Route>
            </Routes>
            </BrowserRouter>
            </div>
        </ErrorBoundary>
    )
}

export default App
