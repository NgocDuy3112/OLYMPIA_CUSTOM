import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link2, Save, X } from "lucide-react"
import { api } from "@shared/lib/api"
import { hasMath } from "@shared/lib/math"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@shared/ui/dialog"
import { Input } from "@shared/ui/input"
import { Label } from "@shared/ui/label"
import { MathText } from "@shared/ui/math-text"
import {
    BUCKET_GROUPS,
    BUCKET_VALUES,
    HINT_MAX,
    buildPayload,
    draftFrom,
    kindFor,
    payloadShapeOf,
    reasonFor,
    stripBridge,
    type AuthorDraft,
    type AuthorRow,
    type AuthorSave,
} from "./question-author/payload-shape"
import { AudiencePreview } from "./question-author/AudiencePreview"
import { MediaField } from "./question-author/MediaField"
import { OptionsField } from "./question-author/OptionsField"

const FIELD = "w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
const SELECT = `h-8 ${FIELD}`
const AREA = `py-2 ${FIELD}`

export type {
    AuthorDraft,
    AuthorRow,
    AuthorSave,
} from "./question-author/payload-shape"

export interface AuthorDialogProps {
    open: boolean
    row?: AuthorRow | null
    bucket?: string
    presetKeywordId?: string
    busy?: boolean
    saveError?: string | null
    onCancel: () => void
    onSave: (input: AuthorSave) => void | Promise<void>
}

export function QuestionAuthorDialog({
    open,
    row = null,
    bucket,
    presetKeywordId,
    busy = false,
    saveError = null,
    onCancel,
    onSave,
}: AuthorDialogProps) {
    const [draft, setDraft] = useState<AuthorDraft>(() => draftFrom(row, bucket, presetKeywordId))
    const [linking, setLinking] = useState(() => Boolean(presetKeywordId) || row?.keywordId != null)
    const hintBorn = Boolean(presetKeywordId) && row === null
    const hintMode = row?.keywordId != null || Boolean(presetKeywordId)

    const patch = (part: Partial<AuthorDraft>) => setDraft((prev) => ({ ...prev, ...part }))

    const shape = payloadShapeOf(draft.bucket, linking)
    const showLink = draft.bucket === "giai-ma" && (linking || hintMode)

    const keywordList = useQuery({
        queryKey: ["keyword-list"],
        queryFn: () =>
            api<{ items: Array<{ id: string; kind: string; questionText: string; status: string; payload: Record<string, unknown> }> }>(
                `/portal/questions?${new URLSearchParams({ kind: "KEYWORD", limit: "100", offset: "0" }).toString()}`
            ),
        enabled: showLink && open,
        staleTime: 15_000,
    })
    const hintPool = useQuery({
        queryKey: ["keyword-hints", draft.keywordId],
        queryFn: () =>
            api<{ items: Array<{ id: string }> }>(
                `/portal/questions?${new URLSearchParams({ kind: "TEXT", keywordId: draft.keywordId, limit: "100", offset: "0" }).toString()}`
            ),
        enabled: open && draft.keywordId.length > 0 && showLink,
        staleTime: 15_000,
    })
    const selfIsHint = row !== null && row.keywordId != null && row.keywordId === draft.keywordId
    let hintOffset = 0
    if (selfIsHint) hintOffset = 1
    const otherHints = Math.max(0, (hintPool.data?.items ?? []).length - hintOffset)
    const hintCapFull = draft.keywordId.length > 0 && otherHints >= HINT_MAX

    const keywordOptions = keywordList.data?.items ?? []

    const changeBucket = (next: string) => {
        if (next !== "giai-ma") {
            setLinking(false)
            patch({ bucket: next, keywordId: "" })
        } else {
            patch({ bucket: next })
        }
    }

    const builtPayload = buildPayload(shape, draft)

    const problem: string | null = (() => {
        if (!draft.bucket) return "Chọn nhóm câu hỏi cho câu này."
        if (!draft.questionText.trim()) return "Câu hỏi cần có nội dung."
        if (builtPayload === null) return reasonFor(shape)
        if (showLink) {
            if (!draft.keywordId) return "Chọn bộ từ khoá mà gợi ý này tham gia."
            if (hintCapFull) {
                return `Bộ này đã đủ ${HINT_MAX}/${HINT_MAX} gợi ý — chuyển hoặc lưu trữ bớt một câu trước.`
            }
        }
        if (row) {
            const changed =
                draft.questionText.trim() !== row.questionText ||
                (draft.keywordId || null) !== (row.keywordId ?? null) ||
                JSON.stringify(stripBridge(builtPayload)) !==
                    JSON.stringify(stripBridge(row.payload ?? {})) ||
                JSON.stringify(draft.media ?? null) !==
                    JSON.stringify(row.media ?? null)
            if (!changed) return "Không có thay đổi nào để lưu."
        }
        return null
    })()

    const save = () => {
        if (problem !== null || busy || builtPayload === null) return
        void onSave({
            kind: kindFor(shape, draft.keywordId),
            questionText: draft.questionText.trim(),
            keywordId: draft.keywordId || null,
            payload: builtPayload,
            tags: [...(row?.tags ?? []).filter((tag) => !BUCKET_VALUES.has(tag)), draft.bucket],
            media: draft.media,
        })
    }

    let dialogTitle = "Câu hỏi mới"
    if (hintBorn) dialogTitle = "Gợi ý mới"
    if (row) dialogTitle = "Sửa câu hỏi"

    let shapeHint = " — gõ câu trả lời"
    if (shape === "keyword") shapeHint = " — ô nhập bí mật cho Giải mã"
    if (shape === "choice") shapeHint = " — thí sinh trả lời miệng, khán giả chọn ô trả lời"
    let acceptedLabel = "Đáp án chấp nhận (mỗi dòng một đáp án)"
    if (shape === "choice") acceptedLabel = "Đáp án chấp nhận — bản tham chiếu của giám khảo (mỗi dòng một đáp án)"
    let hintCapCls = "text-muted-foreground"
    if (hintCapFull) hintCapCls = "text-destructive"
    let capNote = ""
    if (hintCapFull) capNote = " — chuyển hoặc lưu trữ bớt một câu trước."

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel() }}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{dialogTitle}</DialogTitle>
                </DialogHeader>

                <div className="grid gap-4">
                    <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
                        <div className="grid gap-2">
                            <Label htmlFor="q-bucket">Nhóm câu hỏi</Label>
                            <select
                                id="q-bucket"
                                value={draft.bucket}
                                onChange={(event) => changeBucket(event.target.value)}
                                className={SELECT}
                            >
                                <option value="">— chọn một nhóm —</option>
                                {BUCKET_GROUPS.map((group) => (
                                    <optgroup key={group.group} label={group.group}>
                                        {group.choices.map((choice) => (
                                            <option key={choice.value} value={choice.value}>
                                                {choice.label}
                                            </option>
                                        ))}
                                    </optgroup>
                                ))}
                            </select>
                            {draft.bucket && (
                                <p className="text-xs text-muted-foreground">{shapeHint}</p>
                            )}
                        </div>

                    </div>

                    <div className="grid gap-2">
                        <Label htmlFor="q-text">Câu hỏi</Label>
                        <textarea
                            id="q-text"
                            value={draft.questionText}
                            onChange={(event) => patch({ questionText: event.target.value })}
                            rows={3}
                            className={AREA}
                        />
                        {/* Công thức chỉ hiện khi có, để form không thêm một khối trống thường trực. */}
                        {hasMath(draft.questionText) && (
                            <div className="rounded-md border border-input bg-muted/30 px-2 py-1.5 text-sm leading-relaxed">
                                <MathText text={draft.questionText} />
                            </div>
                        )}
                    </div>

                    {shape !== "keyword" && (
                        <div className="grid gap-2">
                            <Label htmlFor="q-accepted">{acceptedLabel}</Label>
                            <textarea
                                id="q-accepted"
                                value={draft.accepted}
                                onChange={(event) => patch({ accepted: event.target.value })}
                                rows={2}
                                placeholder="Hà Nội"
                                className={AREA}
                            />
                        </div>
                    )}

                    <OptionsField
                        shape={shape}
                        options={draft.options}
                        correct={draft.correct}
                        patch={patch}
                    />

                    {shape === "keyword" && (
                        <div className="grid gap-2">
                            <Label htmlFor="q-code">Mã từ khoá</Label>
                            <Input
                                id="q-code"
                                value={draft.code}
                                onChange={(event) => patch({ code: event.target.value })}
                                placeholder="từ khoá bí mật"
                            />
                            <p className="text-xs text-muted-foreground">
                                Thí sinh gõ từ khoá này vào ô Giải Mã; phần câu hỏi bên trên là thứ họ đọc được.
                            </p>
                        </div>
                    )}

                    {showLink && (
                        <div className="grid gap-2 border-t pt-3">
                            <Label htmlFor="q-set">Bộ từ khoá mà gợi ý này tham gia</Label>
                            <select
                                id="q-set"
                                value={draft.keywordId}
                                onChange={(event) => {
                                    const value = event.target.value
                                    if (value) {
                                        patch({ keywordId: value })
                                    } else {
                                        setLinking(false)
                                        patch({ keywordId: "", bucket: "" })
                                    }
                                }}
                                className={SELECT}
                            >
                                <option value="">Không gắn — chọn nhóm câu hỏi khác thay thế</option>
                                {keywordOptions.map((keyword) => (
                                    <option key={keyword.id} value={keyword.id}>
                                        {(keyword.payload as { code?: string }).code || keyword.questionText}
                                    </option>
                                ))}
                            </select>
                            {keywordList.data && keywordOptions.length === 0 && (
                                <span className="text-xs text-amber-700 dark:text-amber-400">
                                    Chưa có câu hỏi KEYWORD nào — tạo từ khoá trước.
                                </span>
                            )}
                            {hintPool.data && draft.keywordId && (
                                <span className={"text-xs " + hintCapCls}>
                                    {otherHints}/{HINT_MAX} gợi ý trong bộ này
                                    {capNote}
                                </span>
                            )}
                        </div>
                    )}
                    {draft.bucket === "giai-ma" && !showLink && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="justify-start"
                            aria-label="Gắn vào bộ từ khóa (hint)"
                            title="Gắn vào bộ từ khóa (hint)"
                            onClick={() => setLinking(true)}
                        >
                            <Link2 className="size-4" />
                        </Button>
                    )}

                    <div className="grid gap-2">
                        <Label>Media (không bắt buộc)</Label>
                        <MediaField media={draft.media} onChange={(media) => patch({ media })} />
                    </div>

                    <AudiencePreview shape={shape} draft={draft} />

                    {saveError && (
                        <p role="alert" className="text-sm text-destructive">{saveError}</p>
                    )}
                </div>

                <DialogFooter>
                    {problem !== null && (
                        <Badge variant="outline" className="mr-auto text-destructive">
                            {problem}
                        </Badge>
                    )}
                    <Button
                        variant="ghost"
                        aria-label="Huỷ"
                        title="Huỷ"
                        onClick={onCancel}
                        disabled={busy}
                    >
                        <X className="size-4" />
                    </Button>
                    <Button
                        aria-label="Lưu"
                        title="Lưu"
                        onClick={save}
                        disabled={problem !== null || busy}
                    >
                        <Save className="size-4" />
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
