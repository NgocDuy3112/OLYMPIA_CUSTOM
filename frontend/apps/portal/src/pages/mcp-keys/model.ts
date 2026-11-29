import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"

export interface ScopeInfo {
    id: string
    title: string
    tools: string[]
    default: boolean
}

export interface ScopesResponse {
    scopes: ScopeInfo[]
}

export interface McpKey {
    id: string
    label: string
    prefix: string
    scopes: string[]
    expiresAt: string | null
    revokedAt: string | null
    lastUsedAt: string | null
    createdAt: string
}

export interface McpKeyPage {
    items: McpKey[]
    total: number
}

export const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" })

export function toolsOfScopeIds(catalogue: ScopeInfo[], scopeIds: string[]): string[] {
    const granted = new Set(scopeIds)
    const tools = new Set<string>()
    for (const scope of catalogue) {
        if (!granted.has(scope.id)) continue
        for (const tool of scope.tools) tools.add(tool)
    }
    return [...tools]
}

export type KeyStatus = {
    label: string
    variant: "default" | "secondary" | "outline"
    className?: string
}

export function statusOf(key: McpKey): KeyStatus {
    if (key.revokedAt) return { label: "Đã thu hồi", variant: "outline", className: "line-through opacity-60" }
    if (key.expiresAt && new Date(key.expiresAt).getTime() < Date.now()) {
        return { label: "Đã hết hạn", variant: "outline", className: "opacity-60" }
    }
    return { label: "Đang dùng", variant: "default" }
}

interface IssueFields {
    label: string
    selected: string[]
    expiresOn: string
    error: string | null
}

export interface IssueForm {
    fields: IssueFields
    setLabel: (value: string) => void
    setExpiresOn: (value: string) => void
    toggleScope: (scopeId: string) => void
    issued: string | null
    reason: string | null
    issueLabel: string
    isPending: boolean
    issue: () => void
    reset: () => void
}

const defaultScopesOf = (catalogue: ScopeInfo[]): string[] =>
    catalogue.filter((scope) => scope.default).map((scope) => scope.id)

export function useIssueKeyForm(catalogue: ScopeInfo[]): IssueForm {
    const queryClient = useQueryClient()
    const defaults = defaultScopesOf(catalogue)
    const [fields, setFields] = useState<IssueFields>({
        label: "",
        selected: defaults,
        expiresOn: "",
        error: null,
    })

    const issue = useMutation({
        mutationFn: () => {
            const body: Record<string, unknown> = { label: fields.label.trim(), scopes: fields.selected }
            if (fields.expiresOn) body.expiresAt = new Date(`${fields.expiresOn}T00:00:00Z`).toISOString()
            return api<{ token: string }>("/portal/mcp-keys", { method: "POST", body: JSON.stringify(body) })
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["mcp-keys"] })
        },
        onError: (cause) => setFields((current) => ({ ...current, error: errorMessage(cause) })),
    })

    // The token arrives once, on the issue response: reading it there keeps a
    // reset from forgetting to clear a copy of it.
    const issued = issue.data?.token ?? null

    let reason: string | null = null
    if (fields.selected.length === 0) reason = "Chọn ít nhất một phạm vi"
    if (!fields.label.trim()) reason = "Nhãn cho biết khoá này dùng vào việc gì"

    let issueLabel = "Cấp khoá"
    if (issue.isPending) issueLabel = "Đang cấp…"

    return {
        fields,
        setLabel: (value) => setFields((current) => ({ ...current, label: value })),
        setExpiresOn: (value) => setFields((current) => ({ ...current, expiresOn: value })),
        toggleScope: (scopeId) =>
            setFields((current) => {
                if (current.selected.includes(scopeId)) {
                    return { ...current, selected: current.selected.filter((id) => id !== scopeId) }
                }
                return { ...current, selected: [...current.selected, scopeId] }
            }),
        issued,
        reason,
        issueLabel,
        isPending: issue.isPending,
        issue: () => issue.mutate(),
        reset: () => {
            setFields({ label: "", selected: defaults, expiresOn: "", error: null })
            issue.reset()
        },
    }
}
