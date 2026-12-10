import { type QuestionAnswerRow } from "@/lib/live"


export function valueText(row: QuestionAnswerRow): string {
    const value = row.value
    if (!value) return "—"
    if (value.text !== undefined) return value.text
    if (value.picked) return value.picked.join(", ")
    return "—"
}
