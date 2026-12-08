export function googleLoginLink(next?: string): string {
    let suffix = ""
    if (next) suffix = `?next=${encodeURIComponent(next)}`
    return `/auth/google${suffix}`
}
