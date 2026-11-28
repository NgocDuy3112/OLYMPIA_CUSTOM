import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api, ApiError } from "@shared/lib/api"
import { ME_QUERY_KEY, type Me } from "@shared/wire/me"

// The key is defined once in `@shared/wire/me` and re-exported here: the gameplay
// app and the shared settings page import it from `@shared/session`.
export { ME_QUERY_KEY }
export type { Me }

export function useMe() {
    return useQuery({
        queryKey: ME_QUERY_KEY,
        queryFn: () => api<Me>("/api/auth/me"),
        retry: false,
        staleTime: 5 * 60_000,
    })
}

export function isUnauthorized(error: unknown): boolean {
    return error instanceof ApiError && error.status === 401
}

export function loginLink(next?: string): string {
    let suffix = ""
    if (next) suffix = `?next=${encodeURIComponent(next)}`
    return `/login${suffix}`
}

export function googleLoginLink(next?: string): string {
    return `/auth/google?next=${encodeURIComponent(next ?? "/")}`
}

interface AuthMethods {
    google: boolean
    password: boolean
}

export function useAuthMethods() {
    return useQuery({
        queryKey: ["auth-methods"],
        queryFn: () => api<AuthMethods>("/api/auth/methods"),
        staleTime: 30 * 60_000,
        retry: false,
    })
}

export function useLogout() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: () => api<{ ok: true }>("/api/auth/logout", { method: "POST" }),
        onSuccess: () => {
            queryClient.setQueryData(ME_QUERY_KEY, null)
        },
    })
}

export function usePasswordLogin() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: { email: string; password: string }) =>
            api<{ ok: true; displayName: string }>(
                "/api/auth/login",
                { method: "POST", body: JSON.stringify(input) }
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
        },
    })
}

export function usePasswordRegister() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: { email: string; password: string; displayName?: string }) =>
            api<{ ok: true; displayName: string }>(
                "/api/auth/register",
                { method: "POST", body: JSON.stringify(input) }
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
        },
    })
}

export function useForgotPassword() {
    return useMutation({
        mutationFn: (input: { email: string }) =>
            api<{ ok: true }>("/api/auth/forgot-password", {
                method: "POST",
                body: JSON.stringify(input),
            }),
    })
}

export function useResetPassword() {
    return useMutation({
        mutationFn: (input: { email: string; code: string; newPassword: string }) =>
            api<{ ok: true }>("/api/auth/reset-password", {
                method: "POST",
                body: JSON.stringify(input),
            }),
    })
}

export function useChangePassword() {
    const queryClient = useQueryClient()
    return useMutation({
        // `currentPassword` is absent on the first-set path (invite accepted late, or a
        // Google-only account): the route takes it as optional and skips the check when
        // the account has no hash yet.
        mutationFn: (input: { currentPassword?: string; newPassword: string }) =>
            api<{ ok: true; displayName: string }>("/api/auth/change-password", {
                method: "POST",
                body: JSON.stringify(input),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries()
        },
    })
}

export interface MyMatch {
    matchId: string
    label: string
    status: "UPCOMING" | "LIVE" | "FINISHED"
    // A match with no clock yet is a normal row (migration 0035), so this is nullable.
    scheduledAt: string | null
    slug: string
    tournamentId: string
    tournamentName: string
}

export function useClaimCode() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (code: string) =>
            api<{ matchId: string; tournamentId: string; slug: string; label: string }>("/api/join/claim", {
                method: "POST",
                body: JSON.stringify({ code }),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries()
        },
    })
}

export function useMyMatches(options: { enabled: boolean } = { enabled: true }) {
    return useQuery({
        queryKey: ["my-matches"],
        queryFn: () => api<{ items: MyMatch[] }>("/api/me/match"),
        enabled: options.enabled,
        retry: false,
        staleTime: 30_000,
    })
}
