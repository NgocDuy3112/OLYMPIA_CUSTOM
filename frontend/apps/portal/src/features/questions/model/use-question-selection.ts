import { useState } from "react"
import type { BankQuestion } from "./types"

export interface QuestionSelection {
    selected: Map<string, BankQuestion>
    toggleSelect: (row: BankQuestion) => void
    /** Tick every row the page is showing, or clear them if they are all ticked. */
    toggleAll: (rows: BankQuestion[]) => void
    clearSelection: () => void
}

/** Bulk actions operate on the rows ticked here; the row itself is kept so the bar can name its buckets. */
export function useQuestionSelection(): QuestionSelection {
    const [selected, setSelected] = useState<Map<string, BankQuestion>>(new Map())

    const toggleSelect = (row: BankQuestion) =>
        setSelected((current) => {
            const next = new Map(current)
            if (next.has(row.id)) next.delete(row.id)
            else next.set(row.id, row)
            return next
        })

    const toggleAll = (rows: BankQuestion[]) =>
        setSelected((current) => {
            const every = rows.length > 0 && rows.every((row) => current.has(row.id))
            const next = new Map(current)
            for (const row of rows) {
                if (every) next.delete(row.id)
                else next.set(row.id, row)
            }
            return next
        })

    return {
        selected,
        toggleSelect,
        toggleAll,
        clearSelection: () => setSelected(new Map()),
    }
}
