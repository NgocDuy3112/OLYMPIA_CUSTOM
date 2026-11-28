import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { ME_QUERY_KEY } from "@shared/session"
import type { ProfilePatch } from "./types"

/** What the route answers on success (design §4 — body of the PATCH tests). */
export interface ProfileResult {
    displayName: string
    discordId: string | null
    avatarUrl: string | null
}

/**
 * `PATCH /api/auth/profile` (design-player-settings §3.2b): the player edits
 * their own row — no user id travels in the URL or the body.
 *
 * No optimistic update: `me` is one small object, and a refetch is both cheap
 * and the only way the page can be sure it shows what the server stores
 * (design decision, §3.3).
 */
export function useUpdateProfile() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (patch: ProfilePatch) =>
            api<ProfileResult>("/api/auth/profile", {
                method: "PATCH",
                body: JSON.stringify(patch),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
        },
    })
}
