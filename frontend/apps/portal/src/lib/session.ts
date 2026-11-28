import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api, ApiError } from "@shared/lib/api"
import { ME_QUERY_KEY, type Me } from "@shared/wire/me"

// One type/key for both surfaces (design-review §2.2, J1); the URL below is the
// portal's own and never a runtime parameter — that is how H1 happened.
export { ME_QUERY_KEY }
export type { Me }

export function useMe() {
    return useQuery({
        queryKey: ME_QUERY_KEY,
        queryFn: () => api<Me>("/portal/auth/me"),
        retry: false,
        staleTime: 5 * 60_000,
    })
}


export function useLogout() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: () => api<{ ok: true }>("/portal/auth/logout", { method: "POST" }),
        onSuccess: () => {
            queryClient.setQueryData(ME_QUERY_KEY, null)
        },
    })
}

/**
 * The portal twin of the gameplay change-password (design-review P2). A portal
 * operator holds `portal_session` only, so `/api/auth/change-password`
 * (`RequireAuthAsync(GAMEPLAY)`) always answered 401 — the reason `/password`
 * was dead on this surface.
 */
export function useChangePassword() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: { currentPassword?: string; newPassword: string }) =>
            api<{ ok: true; displayName: string }>("/portal/auth/change-password", {
                method: "POST",
                body: JSON.stringify(input),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries()
        },
    })
}

export function isUnauthorized(error: unknown): boolean {
    return error instanceof ApiError && error.status === 401
}
