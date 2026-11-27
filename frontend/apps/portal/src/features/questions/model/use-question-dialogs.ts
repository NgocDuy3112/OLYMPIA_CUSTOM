import { useState } from "react"
import type { BankQuestion } from "./types"

export interface EditorState {
    open: boolean
    row: BankQuestion | null
    presetKeywordId?: string
    bucket?: string
}

export interface QuestionDialogs {
    flash: { id: string; message: string } | null
    setFlash: (value: { id: string; message: string } | null) => void
    bulkFlash: string | null
    setBulkFlash: (value: string | null) => void
    confirming: BankQuestion | null
    setConfirming: (row: BankQuestion | null) => void
    editor: EditorState
    openNew: (bucket?: string) => void
    openEdit: (row: BankQuestion) => void
    openHint: (keywordId: string) => void
    closeEditor: () => void
    previewing: BankQuestion | null
    setPreviewing: (row: BankQuestion | null) => void
    addRows: BankQuestion[] | null
    setAddRows: (rows: BankQuestion[] | null) => void
}

interface DialogState {
    flash: { id: string; message: string } | null
    bulkFlash: string | null
    confirming: BankQuestion | null
    editor: EditorState
    previewing: BankQuestion | null
    addRows: BankQuestion[] | null
}

const CLOSED_EDITOR: EditorState = { open: false, row: null }

const INITIAL: DialogState = {
    flash: null,
    bulkFlash: null,
    confirming: null,
    editor: CLOSED_EDITOR,
    previewing: null,
    addRows: null,
}

/** Everything that opens over the list: the flash lines, the archive confirm, the author dialog, the preview drawer. */
export function useQuestionDialogs(): QuestionDialogs {
    const [dialogs, setDialogs] = useState<DialogState>(INITIAL)

    return {
        flash: dialogs.flash,
        setFlash: (value) => setDialogs((current) => ({ ...current, flash: value })),
        bulkFlash: dialogs.bulkFlash,
        setBulkFlash: (value) => setDialogs((current) => ({ ...current, bulkFlash: value })),
        confirming: dialogs.confirming,
        setConfirming: (row) => setDialogs((current) => ({ ...current, confirming: row })),
        editor: dialogs.editor,
        openNew: (bucket) =>
            setDialogs((current) => ({ ...current, editor: { open: true, row: null, bucket } })),
        openEdit: (row) => setDialogs((current) => ({ ...current, editor: { open: true, row } })),
        openHint: (keywordId) =>
            setDialogs((current) => ({
                ...current,
                editor: { open: true, row: null, presetKeywordId: keywordId, bucket: "giai-ma" },
            })),
        closeEditor: () => setDialogs((current) => ({ ...current, editor: CLOSED_EDITOR })),
        previewing: dialogs.previewing,
        setPreviewing: (row) => setDialogs((current) => ({ ...current, previewing: row })),
        addRows: dialogs.addRows,
        setAddRows: (rows) => setDialogs((current) => ({ ...current, addRows: rows })),
    }
}
