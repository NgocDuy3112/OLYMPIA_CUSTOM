import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { ME_QUERY_KEY } from "@shared/session"
import type { ProfilePatch } from "./types"

export interface ProfileResult {
    displayName: string
    discordId: string | null
    avatarUrl: string | null
}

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
