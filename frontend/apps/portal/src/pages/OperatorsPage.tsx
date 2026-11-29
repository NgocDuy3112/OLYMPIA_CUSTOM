import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { UserPlus } from "lucide-react"
import { api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import { Button } from "@shared/ui/button"
import { Card, CardContent } from "@shared/ui/card"
import { EmptyState, ErrorPanel, ListSkeleton, Page, PageHeader } from "@/components/page"
import { cardTable } from "./table-frame"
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
                        <OperatorsTable operators={operators} />
                    </CardContent>
                </Card>
            )}

            {inviting && <InviteOperatorDialog open={inviting} onClose={() => setInviting(false)} />}
        </Page>
    )
}
