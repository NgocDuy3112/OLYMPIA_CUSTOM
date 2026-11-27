import { Download, ScrollText, SearchX } from "lucide-react"
import { auditExportUrl, useAuditEvents, useAuditEventsActions, useAuditStream } from "@shared/http/audit"
import { errorMessage } from "@shared/lib/error-text"
import type { StreamStatus } from "@shared/lib/ws"
import { Badge } from "@shared/ui/badge"
import { Button, buttonVariants } from "@shared/ui/button"
import { Card, CardContent, CardFooter } from "@shared/ui/card"
import { Input } from "@shared/ui/input"
import { EmptyState, ErrorPanel, ListSkeleton, Page, PageHeader } from "@/components/page"
import { cardTable } from "./table-frame"
import { AuditEventTable } from "./audit/AuditEventTable"
import { useAuditFilters, useAuditRows } from "./audit/model"

const SELECT_CLASS =
    "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

function streamLabel(status: StreamStatus): string {
    if (status === "live") return "Live"
    if (status === "reconnecting" || status === "connecting") return "Reconnecting"
    return "Paused"
}

export function AuditPage() {
    const filters = useAuditFilters()
    const rows = useAuditRows()

    const streamStatus = useAuditStream(filters.params)
    const list = useAuditEvents(filters.params, streamStatus)
    const actions = useAuditEventsActions()

    const items = list.data?.items ?? []
    const total = list.data?.total ?? 0

    let listSlot = <AuditEventTable rows={items} model={rows} />
    if (items.length === 0) {
        let emptyTitle = "No audit events yet"
        let emptyDescription = "Actions taken in the portal will show up here."
        if (filters.filtering) {
            emptyTitle = "No audit event matches these filters"
            emptyDescription = "Try a different search or clear the filters."
        }
        listSlot = (
            <EmptyState
                icon={filters.filtering ? SearchX : ScrollText}
                title={emptyTitle}
                description={emptyDescription}
            />
        )
    }
    if (list.isError) listSlot = <ErrorPanel message={errorMessage(list.error)} />
    if (list.isPending) listSlot = <ListSkeleton />

    return (
        <Page>
            <PageHeader
                title="Audit log"
                description="Every action taken in the portal, newest first."
                actions={
                    <>
                        <Badge variant={streamStatus === "live" ? "default" : "outline"}>
                            {streamLabel(streamStatus)}
                        </Badge>
                        <a
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                            href={auditExportUrl(filters.params)}
                            download
                        >
                            <Download className="size-4" aria-hidden /> Export CSV
                        </a>
                    </>
                }
            />

            <div className="flex flex-wrap items-end gap-3">
                <Input
                    className="w-full sm:w-64"
                    placeholder="Search…"
                    aria-label="Search audit events"
                    maxLength={200}
                    value={filters.input.searchInput}
                    onChange={(event) => filters.setSearch(event.target.value)}
                />
                <select
                    aria-label="Action"
                    className={SELECT_CLASS}
                    value={filters.input.action}
                    onChange={(event) => filters.setAction(event.target.value)}
                >
                    <option value="">All actions</option>
                    {actions.data?.actions.map((name) => (
                        <option key={name} value={name}>
                            {name}
                        </option>
                    ))}
                </select>
                <Input
                    className="w-40"
                    type="date"
                    aria-label="From"
                    value={filters.input.from}
                    onChange={(event) => filters.setFrom(event.target.value)}
                />
                <Input
                    className="w-40"
                    type="date"
                    aria-label="To"
                    value={filters.input.to}
                    onChange={(event) => filters.setTo(event.target.value)}
                />
                <Button
                    variant="outline"
                    disabled={!filters.filtering && filters.input.searchInput.length === 0}
                    onClick={filters.clear}
                >
                    Clear filters
                </Button>
                <span className="ml-auto text-sm text-muted-foreground">{filters.rangeText(total)}</span>
            </div>

            <Card>
                <CardContent className={cardTable}>{listSlot}</CardContent>
                <CardFooter className="justify-end gap-2">
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={!filters.canGoBack || list.isFetching}
                        onClick={filters.previousPage}
                    >
                        Previous
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={!filters.canGoForward(total) || list.isFetching}
                        onClick={filters.nextPage}
                    >
                        Next
                    </Button>
                </CardFooter>
            </Card>
        </Page>
    )
}
