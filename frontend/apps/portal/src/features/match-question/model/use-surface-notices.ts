import { useState } from "react"

export interface SurfaceNoticeState {
    flash: string | null
    conflict: string | null
    notice: string | null
    importOpen: boolean
}

const EMPTY: SurfaceNoticeState = { flash: null, conflict: null, notice: null, importOpen: false }

export interface SurfaceNotices extends SurfaceNoticeState {
    patch: (next: Partial<SurfaceNoticeState>) => void
    clear: () => void
}

export function useSurfaceNotices(): SurfaceNotices {
    const [state, setState] = useState<SurfaceNoticeState>(EMPTY)
    return {
        ...state,
        patch: (next) => setState((current) => ({ ...current, ...next })),
        clear: () => setState(EMPTY),
    }
}
