import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@shared/lib/api"
import { errorMessage } from "@shared/lib/error-text"

export interface Operator {
    id: string
    username: string
    displayName: string
    role: "ADMIN" | "OPERATOR"
    disabledAt: string | null
    createdAt: string
    /** Nullable: operators created before Q3 — and every invite-only account — have none. */
    email: string | null
}

export const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,50}$/
const MIN_PASSWORD_LENGTH = 12
/** Mirrors `PlayerProfileRules.EmailPattern` on the server (client-side first pass only). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

interface InviteFields {
    username: string
    displayName: string
    email: string
    password: string
    confirmPassword: string
    error: string | null
}

const EMPTY_FIELDS: InviteFields = {
    username: "",
    displayName: "",
    email: "",
    password: "",
    confirmPassword: "",
    error: null,
}

export interface InviteForm {
    fields: InviteFields
    setUsername: (value: string) => void
    setDisplayName: (value: string) => void
    setEmail: (value: string) => void
    setPassword: (value: string) => void
    setConfirmPassword: (value: string) => void
    inviteToken: string | null
    accepted: boolean
    create: {
        mutate: () => void
        isPending: boolean
    }
    accept: {
        mutate: (input: { token: string; password: string }) => void
        isPending: boolean
        isError: boolean
        error: unknown
    }
    createReason: string | null
    createLabel: string
    acceptReason: string | null
    busy: boolean
    reset: () => void
}

export function useInviteOperatorForm(): InviteForm {
    const queryClient = useQueryClient()
    const [fields, setFields] = useState<InviteFields>(EMPTY_FIELDS)

    const create = useMutation({
        mutationFn: () => {
            const patch: { displayName?: string; email?: string } = {}
            if (fields.displayName.trim()) patch.displayName = fields.displayName.trim()
            if (fields.email.trim()) patch.email = fields.email.trim()
            return api<{ inviteToken: string }>("/portal/operators", {
                method: "POST",
                body: JSON.stringify({
                    username: fields.username.trim(),
                    ...patch,
                }),
            })
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["operators"] })
        },
        onError: (cause) => setFields((current) => ({ ...current, error: errorMessage(cause) })),
    })

    const accept = useMutation({
        mutationFn: (input: { token: string; password: string }) =>
            api<{ ok: true }>("/portal/invites/accept", {
                method: "POST",
                body: JSON.stringify(input),
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ["operators"] })
        },
    })

    // The token comes back once, on the create response: the dialog reads it from
    // the mutation instead of copying it into state that a reset can forget.
    const inviteToken = create.data?.inviteToken ?? null

    const usernameOk = USERNAME_PATTERN.test(fields.username.trim())
    const emailOk = !fields.email.trim() || EMAIL_PATTERN.test(fields.email.trim())
    let createReason: string | null = null
    if (!usernameOk) createReason = "3–50 chars: letters, digits, dot, dash, underscore"
    if (!fields.username.trim()) createReason = "A username is required"
    if (!emailOk) createReason = "That email address does not look right"

    let createLabel = "Create operator"
    if (create.isPending) createLabel = "Creating…"

    let acceptReason: string | null = null
    if (fields.password.length < MIN_PASSWORD_LENGTH) acceptReason = "At least 12 characters"
    else if (fields.confirmPassword !== fields.password) acceptReason = "Passwords do not match"

    return {
        fields,
        setUsername: (value) => setFields((current) => ({ ...current, username: value })),
        setDisplayName: (value) => setFields((current) => ({ ...current, displayName: value })),
        setEmail: (value) => setFields((current) => ({ ...current, email: value })),
        setPassword: (value) => setFields((current) => ({ ...current, password: value })),
        setConfirmPassword: (value) =>
            setFields((current) => ({ ...current, confirmPassword: value })),
        inviteToken,
        accepted: accept.isSuccess,
        create: { mutate: () => create.mutate(), isPending: create.isPending },
        accept: {
            mutate: (input) => accept.mutate(input),
            isPending: accept.isPending,
            isError: accept.isError,
            error: accept.error,
        },
        createReason,
        createLabel,
        acceptReason,
        busy: create.isPending || accept.isPending,
        reset: () => {
            setFields(EMPTY_FIELDS)
            create.reset()
            accept.reset()
        },
    }
}
