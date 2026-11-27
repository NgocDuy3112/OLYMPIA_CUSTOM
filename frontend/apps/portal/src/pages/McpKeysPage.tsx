import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Copy, Plus } from "lucide-react"
import { api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"
import { Button } from "@shared/ui/button"
import { Card, CardContent } from "@shared/ui/card"
import { EmptyState, ErrorPanel, ListSkeleton, Page, PageHeader } from "@/components/page"
import { cardTable } from "./table-frame"
import { IssueKeyDialog } from "./mcp-keys/IssueKeyDialog"
import { McpKeysTable } from "./mcp-keys/McpKeysTable"
import { RevokeDialog } from "./mcp-keys/RevokeDialog"
import type { McpKey, McpKeyPage, ScopesResponse } from "./mcp-keys/model"

type KeyDialog = { kind: "issue" } | { kind: "revoke"; key: McpKey } | null

export function McpKeysPage() {
    const list = useQuery({
        queryKey: ["mcp-keys"],
        queryFn: () => api<McpKeyPage>("/portal/mcp-keys?limit=50&offset=0"),
    })

    const scopes = useQuery({
        queryKey: ["mcp-keys", "scopes"],
        queryFn: () => api<ScopesResponse>("/portal/mcp-keys/scopes"),
    })

    // One slot, not two flags: issuing a key and revoking one cannot both be open.
    const [dialog, setDialog] = useState<KeyDialog>(null)

    const keys = list.data?.items ?? []

    return (
        <Page>
            <PageHeader
                title="MCP keys"
                description="Tokens for the agents that read and write through MCP."
                actions={
                    <Button size="sm" disabled={!scopes.data} onClick={() => setDialog({ kind: "issue" })}>
                        <Plus className="size-4" aria-hidden /> New key
                    </Button>
                }
            />

            {(list.isPending || scopes.isPending) && <ListSkeleton />}
            {list.isError && <ErrorPanel message={errorMessage(list.error)} />}
            {scopes.isError && <ErrorPanel message={errorMessage(scopes.error)} />}

            {list.data && keys.length === 0 && (
                <EmptyState
                    icon={Copy}
                    title="No keys yet"
                    description="Issue the first key for the agent that should read your tournaments."
                />
            )}

            {list.data && scopes.data && keys.length > 0 && (
                <Card>
                    <CardContent className={cardTable}>
                        <McpKeysTable
                            keys={keys}
                            catalogue={scopes.data.scopes}
                            onRevoke={(key) => setDialog({ kind: "revoke", key })}
                        />
                    </CardContent>
                </Card>
            )}

            {dialog?.kind === "issue" && scopes.data && (
                <IssueKeyDialog
                    open
                    onClose={() => setDialog(null)}
                    catalogue={scopes.data.scopes}
                />
            )}
            <RevokeDialog
                keyRow={dialog?.kind === "revoke" ? dialog.key : null}
                onClose={() => setDialog(null)}
            />
        </Page>
    )
}
