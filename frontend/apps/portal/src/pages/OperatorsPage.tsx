import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { UserPlus } from "lucide-react"
import { api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import { Button } from "@shared/ui/button"
import { Card, CardContent } from "@shared/ui/card"
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog"
import { EmptyState, ErrorPanel, ListSkeleton, Page, PageHeader } from "@/components/page"
import { useMe } from "@/lib/session"
import { cardTable } from "./table-frame"
import { useDeleteOperator } from "./operators/api"
import { EditOperatorDialog } from "./operators/EditOperatorDialog"
import { InviteOperatorDialog } from "./operators/InviteOperatorDialog"
import { OperatorsTable } from "./operators/OperatorsTable"
import type { Operator } from "./operators/model"

export function OperatorsPage() {
    const list = useQuery({
        queryKey: ["operators"],
        queryFn: () => api<{ items: Operator[] }>("/portal/operators"),
        retry: false,
    })
    const [inviting, setInviting] = useState(false)
    const [editing, setEditing] = useState<Operator | null>(null)
    const [deleting, setDeleting] = useState<Operator | null>(null)
    const remove = useDeleteOperator()
    const me = useMe()

    const operators = list.data?.items ?? []

    return (
        <Page>
            <PageHeader
                title="Người vận hành"
                description="Tài khoản nhân sự có thể điều hành một trận trực tiếp."
                actions={
                    <Button size="sm" onClick={() => setInviting(true)}>
                        <UserPlus className="size-4" aria-hidden /> Người vận hành mới
                    </Button>
                }
            />

            {list.isPending && <ListSkeleton />}
            {list.isError && <ErrorPanel message={errorMessage(list.error)} />}

            {list.data && operators.length === 0 && (
                <EmptyState
                    icon={UserPlus}
                    title="Chưa có tài khoản nhân sự"
                    description="Tạo người vận hành đầu tiên — token mời chỉ hiện một lần."
                />
            )}

            {list.data && operators.length > 0 && (
                <Card>
                    <CardContent className={cardTable}>
                        <OperatorsTable
                            operators={operators}
                            meId={me.data?.id ?? null}
                            busy={remove.isPending}
                            onEdit={(operator) => {
                                remove.reset()
                                setEditing(operator)
                            }}
                            onDelete={(operator) => {
                                remove.reset()
                                setDeleting(operator)
                            }}
                        />
                    </CardContent>
                </Card>
            )}

            {inviting && <InviteOperatorDialog open={inviting} onClose={() => setInviting(false)} />}

            {editing !== null && (
                <EditOperatorDialog operator={editing} onClose={() => setEditing(null)} />
            )}

            {deleting !== null && (
                <ConfirmDeleteDialog
                    title="Xoá người vận hành?"
                    subject={deleting.displayName}
                    description="Tài khoản bị xoá hẳn khỏi hệ thống. Câu hỏi và điểm họ đã tạo vẫn ở lại, được ghi dưới tên admin đang xoá. Người vận hành còn sở hữu giải đấu thì phải xoá giải trước."
                    error={remove.isError ? errorMessage(remove.error) : null}
                    pending={remove.isPending}
                    onCancel={() => {
                        setDeleting(null)
                        remove.reset()
                    }}
                    onConfirm={() =>
                        remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })
                    }
                />
            )}
        </Page>
    )
}
