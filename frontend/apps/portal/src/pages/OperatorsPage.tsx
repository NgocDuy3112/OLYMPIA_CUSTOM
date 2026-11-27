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
                title="Operators"
                description="Staff accounts that can run a live match."
                actions={
                    <Button size="sm" onClick={() => setInviting(true)}>
                        <UserPlus className="size-4" aria-hidden /> New operator
                    </Button>
                }
            />

            {list.isPending && <ListSkeleton />}
            {list.isError && <ErrorPanel message={errorMessage(list.error)} />}

            {list.data && operators.length === 0 && (
                <EmptyState
                    icon={UserPlus}
                    title="No staff accounts"
                    description="Create the first operator — their invite token is shown once."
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
