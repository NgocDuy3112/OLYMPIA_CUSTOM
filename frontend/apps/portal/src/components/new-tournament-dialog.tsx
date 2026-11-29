import { useId, useState, type SubmitEvent } from "react"
import { Button } from "@shared/ui/button"
import {
    Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@shared/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@shared/ui/field"
import { Input } from "@shared/ui/input"
import { useCreateTournament } from "@/lib/tournaments"

export function NewTournamentDialog({
    open,
    onOpenChange,
}: {
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const create = useCreateTournament()
    const formId = useId()

    const [name, setName] = useState("")
    const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC")

    const submit = (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (create.isPending) return

        create.mutate(
            {
                name,
                visibility
            },
            {
                onSuccess: () => {
                    setName("")
                    onOpenChange(false)
                },
            }
        )
    }

    let createLabel = "Tạo giải đấu"
    if (create.isPending) createLabel = "Đang tạo…"

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Giải đấu mới</DialogTitle>
                </DialogHeader>

                <form id={formId} onSubmit={submit}>
                    <FieldGroup>
                        <Field>
                            <FieldLabel htmlFor="tournament-name">Tên giải</FieldLabel>
                            <Input
                                id="tournament-name"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                placeholder="Giải 2026"
                                required
                            />
                        </Field>

                        <Field>
                            <FieldLabel htmlFor="tournament-visibility">Chế độ hiển thị</FieldLabel>
                            <select
                                id="tournament-visibility"
                                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                                value={visibility}
                                onChange={(event) =>
                                    setVisibility(event.target.value as "PUBLIC" | "PRIVATE")
                                }
                            >
                                <option value="PUBLIC">Công khai</option>
                                <option value="PRIVATE">Riêng tư</option>
                            </select>
                            <FieldDescription>
                                Giải riêng tư chỉ admin và chủ giải thấy được.
                            </FieldDescription>
                        </Field>

                        {create.isError && (
                            <p role="alert" className="text-sm text-destructive">
                                {create.error.message}
                            </p>
                        )}
                    </FieldGroup>
                </form>

                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={create.isPending}
                    >
                        Huỷ
                    </Button>
                    <Button type="submit" form={formId} disabled={create.isPending}>
                        {createLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
