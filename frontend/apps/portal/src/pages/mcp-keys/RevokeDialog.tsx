import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import { Button } from "@shared/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@shared/ui/dialog"
import type { McpKey } from "./model"

export function RevokeDialog({ keyRow, onClose }: { keyRow: McpKey | null; onClose: () => void }) {
    const queryClient = useQueryClient()
    const [error, setError] = useState<string | null>(null)

    const revoke = useMutation({
        mutationFn: (id: string) =>
            api<{ revoked: number; ids: string[] }>("/portal/mcp-keys/revoke", {
                method: "POST",
                body: JSON.stringify({ ids: [id] }),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["mcp-keys"] })
            onClose()
        },
        onError: (cause) => setError(errorMessage(cause)),
    })

    let revokeLabel = "Thu hồi khoá"
    if (revoke.isPending) revokeLabel = "Đang thu hồi…"

    return (
        <Dialog
            open={keyRow !== null}
            onOpenChange={(next) => {
                if (!next) {
                    if (revoke.isPending) return
                    onClose()
                }
            }}
        >
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Thu hồi khoá này?</DialogTitle>
                </DialogHeader>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={onClose}>Huỷ</Button>
                    <Button
                        variant="destructive"
                        disabled={revoke.isPending}
                        onClick={() => {
                            if (keyRow !== null) revoke.mutate(keyRow.id)
                        }}
                    >
                        {revokeLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
