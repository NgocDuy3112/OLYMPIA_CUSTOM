import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import type { Operator } from "./model"

export function useUpdateOperator() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: {
            userId: string
            username: string
            displayName: string
            email: string | null
        }) =>
            api<Operator>(`/portal/operators/${input.userId}`, {
                method: "PATCH",
                body: JSON.stringify({
                    username: input.username,
                    displayName: input.displayName,
                    email: input.email,
                }),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["operators"] })
        },
    })
}

export function useDeleteOperator() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (userId: string) =>
            api<void>(`/portal/operators/${userId}`, { method: "DELETE" }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["operators"] })
        },
    })
}
