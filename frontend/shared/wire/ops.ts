export interface PreflightCheck {
    key: string
    ok: boolean
    required: boolean
    detail: string
}

export interface PreflightSeat {
    userId: string
    name: string
    connected: boolean
    camera: boolean
    mic: boolean
    discordLinked: boolean
    voiceReportedOn: boolean
    lastEventAt: string | null
}

export interface PreflightReport {
    ok: boolean
    at: string
    checks: PreflightCheck[]
    seats: PreflightSeat[]
}
