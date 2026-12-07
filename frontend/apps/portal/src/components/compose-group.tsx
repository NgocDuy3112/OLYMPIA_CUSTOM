import { useCallback, useState } from "react"
import {
    DndContext,
    DragOverlay,
    KeyboardSensor,
    PointerSensor,
    closestCenter,
    useDraggable,
    useDroppable,
    useSensor,
    useSensors,
    type DragEndEvent,
} from "@dnd-kit/core"
import {
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical, Music, Plus, Video, X } from "lucide-react"
import { Badge } from "@shared/ui/badge"
import { Button } from "@shared/ui/button"
import type { QuestionMedia } from "@shared/wire/questions"
import { MathText } from "@shared/ui/math-text"


export interface ComposeRow {
    id: string 
    primary: string 
    secondary?: string 
    badge?: string 
    warning?: boolean 
    /** The short handle the desk says out loud ("KD_15", "BP_3"). */
    code?: string
    /** The right answer; the row is hard to check against without it. */
    answer?: string
    media?: QuestionMedia | null
}

interface ActiveData {
    role: "row" | "picker"
    groupId?: string
    index?: number
    sourceId?: string
    label?: string
    badge?: string
}

interface OverData {
    role: "row" | "list"
    groupId: string
    index?: number
    count?: number
}


export interface ComposeDndProviderProps {
    children: React.ReactNode
    onAdd: (sourceId: string, groupId: string, index: number) => void
    onReorder: (groupId: string, from: number, to: number) => void
}

export function ComposeDndProvider({
    children,
    onAdd,
    onReorder,
}: ComposeDndProviderProps) {
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    )

    const handleDragEnd = useCallback(
        (event: DragEndEvent) => {
            const active = event.active.data.current as ActiveData | undefined
            const over = (event.over?.data.current ?? undefined) as OverData | undefined
            if (!event.over || !active || !over) return

            if (active.role === "picker" && active.sourceId) {
                if (over.role === "row") onAdd(active.sourceId, over.groupId, over.index ?? 0)
                else onAdd(active.sourceId, over.groupId, over.count ?? 0)
                return
            }

            if (active.role === "row") {
                if (!active.groupId || over.groupId !== active.groupId) return
                const from = active.index ?? 0
                let to = Math.max(0, (over.count ?? 1) - 1)
                if (over.role === "row") to = over.index ?? from
                if (from !== to) onReorder(active.groupId, from, to)
            }
        },
        [onAdd, onReorder]
    )

    const [dragging, setDragging] = useState<ActiveData | null>(null)

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={(event) =>
                setDragging((event.active.data.current as ActiveData | undefined) ?? null)
            }
            onDragCancel={() => setDragging(null)}
            onDragEnd={(event) => {
                setDragging(null)
                handleDragEnd(event)
            }}
        >
            {children}
            <DragOverlay>
                {dragging?.label && (
                    <div className="pointer-events-none flex max-w-64 items-center gap-2 rounded-md border border-primary bg-background px-2 py-1.5 text-sm shadow-lg">
                        <GripVertical className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 truncate">{dragging.label}</span>
                        {dragging.badge && (
                            <Badge variant="outline" className="shrink-0">
                                {dragging.badge}
                            </Badge>
                        )}
                    </div>
                )}
            </DragOverlay>
        </DndContext>
    )
}


export interface ComposeGroupProps {
    groupId: string 
    label: string 
    typeLabel?: string 
    filled: number
    required: number
    rows: ComposeRow[]
    editable?: boolean
    onRemove?: (rowId: string) => void
    onAddClick?: () => void
    emptyHint?: string
}

export function ComposeGroup({
    groupId,
    label,
    typeLabel,
    filled,
    required,
    rows,
    editable = false,
    onRemove,
    onAddClick,
    emptyHint = "Kéo câu hỏi từ ngân hàng vào nhóm này",
}: ComposeGroupProps) {
    const { setNodeRef, isOver } = useDroppable({
        id: `list:${groupId}`,
        data: { role: "list", groupId, count: rows.length } satisfies OverData,
    })

    const complete = required === 0 || filled >= required
    let coverage = `${filled}`
    if (required > 0) {
        let mark = "⚠"
        if (complete) mark = "✓"
        coverage = `${filled}/${required} ${mark}`
    }
    let sectionBorder = "border-border"
    if (isOver) {
        if (editable) sectionBorder = "border-primary"
    }
    let coverageCls = "text-amber-700 dark:text-amber-400"
    if (complete) coverageCls = "text-muted-foreground"

    return (
        <section
            ref={setNodeRef}
            aria-label={`Nhóm ${label}`}
            className={
                "rounded-lg border bg-card transition-colors " + sectionBorder
            }
        >
            <header className="flex items-center gap-2 border-b border-border px-3 py-2">
                <span className="text-sm font-semibold">{label}</span>
                {typeLabel && <Badge variant="secondary">{typeLabel}</Badge>}
                <span
                    className={
                        "ml-auto text-xs font-medium " + coverageCls
                    }
                >
                    {coverage}
                </span>
            </header>

            <SortableContext
                items={rows.map((row) => row.id)}
                strategy={verticalListSortingStrategy}
            >
                <ul className="grid gap-1 p-2">
                    {rows.length === 0 && (
                        <li className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                            {emptyHint}
                        </li>
                    )}
                    {rows.map((row, index) => (
                        <SortableGroupRow
                            key={row.id}
                            row={row}
                            groupId={groupId}
                            index={index}
                            editable={editable}
                            onRemove={onRemove}
                        />
                    ))}
                </ul>
            </SortableContext>

            {editable && onAddClick && (
                <div className="px-2 pb-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        className="w-full justify-start text-muted-foreground"
                        onClick={onAddClick}
                    >
                        <Plus className="size-4" /> thêm câu
                    </Button>
                </div>
            )}
        </section>
    )
}

function SortableGroupRow({
    row,
    groupId,
    index,
    editable,
    onRemove,
}: {
    row: ComposeRow
    groupId: string
    index: number
    editable: boolean
    onRemove?: (rowId: string) => void
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
        useSortable({
            id: row.id,
            data: {
                role: "row",
                groupId,
                index,
                label: row.primary,
                badge: row.badge,
            } satisfies ActiveData,
            disabled: !editable,
        })

    let dragCls = ""
    if (isDragging) dragCls = "opacity-60 shadow-sm"

    return (
        <li
            ref={setNodeRef}
            style={{
                transform: CSS.Transform.toString(transform),
                transition,
            }}
            className={
                "flex items-start gap-2.5 rounded-md border border-border bg-background px-2.5 py-2 text-sm " + dragCls
            }
        >
            {editable && (
                <button
                    type="button"
                    {...attributes}
                    {...listeners}
                    aria-label={`Kéo để sắp xếp: ${row.primary}`}
                    className="mt-0.5 touch-none cursor-grab text-muted-foreground hover:text-foreground"
                >
                    <GripVertical className="size-4" />
                </button>
            )}

            <MediaThumb media={row.media} />

            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex min-w-0 items-baseline gap-2">
                    {row.code && (
                        <span className="shrink-0 rounded border border-border/70 bg-muted px-1.5 py-px font-mono text-[10px] font-medium text-muted-foreground">
                            {row.code}
                        </span>
                    )}
                    <MathText
                        className="line-clamp-2 min-w-0 flex-1 leading-snug"
                        title={row.primary}
                        text={row.primary}
                    />
                </div>
                {row.answer && row.answer !== "" && (
                    <p
                        className="line-clamp-2 text-xs leading-relaxed text-muted-foreground"
                        title={row.answer}
                    >
                        <span className="font-medium text-foreground/70">Đáp án:</span>{" "}
                        <MathText text={row.answer} />
                    </p>
                )}
            </div>

            <div className="flex max-w-[45%] shrink-0 flex-wrap items-center justify-end gap-1.5 pt-0.5">
                {row.secondary && (
                    <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                        {row.secondary}
                    </span>
                )}
                {row.badge && (
                    <Badge variant="outline" className="shrink-0">
                        {row.badge}
                    </Badge>
                )}
                {row.warning && (
                    <span
                        className="shrink-0 text-amber-700 dark:text-amber-400"
                        title="Nguồn đã sửa kể từ khi sao chép"
                        aria-label="Nguồn đã sửa"
                    >
                        ⚠
                    </span>
                )}
                {editable && onRemove && (
                    <button
                        type="button"
                        onClick={() => onRemove(row.id)}
                        aria-label={`Gỡ khỏi trận: ${row.primary}`}
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                    >
                        <X className="size-4" />
                    </button>
                )}
            </div>
        </li>
    )
}

/**
 * What the desk has to recognise a question by at a glance. An image gets its own frame, an
 * audio or video question gets the icon that says why there is no frame, and a question with
 * no media gets nothing at all rather than a placeholder that eats the row's width.
 */
function MediaThumb({ media }: { media: QuestionMedia | null | undefined }) {
    if (!media) return null
    if (media.type === "image") {
        return (
            <a
                href={media.url}
                target="_blank"
                rel="noreferrer"
                title="Mở ảnh của câu hỏi"
                className="mt-0.5 shrink-0 overflow-hidden rounded border border-border bg-muted"
            >
                <img
                    src={media.url}
                    alt=""
                    loading="lazy"
                    className="size-11 object-cover transition hover:opacity-80"
                />
            </a>
        )
    }
    const Icon = media.type === "audio" ? Music : Video
    return (
        <a
            href={media.url}
            target="_blank"
            rel="noreferrer"
            title={`Mở ${media.type === "audio" ? "tệp âm thanh" : "video"} của câu hỏi`}
            className="mt-0.5 flex size-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded border border-border bg-muted text-muted-foreground transition hover:text-foreground"
        >
            <Icon className="size-4" aria-hidden />
            <span className="text-[9px] uppercase leading-none">
                {media.type === "audio" ? "audio" : "video"}
            </span>
        </a>
    )
}


export interface BankPickerItemProps {
    sourceId: string
    primary: string
    secondary?: string
    typeBadge?: string
    disabled?: boolean
    onClick?: () => void
}

export function BankPickerItem({
    sourceId,
    primary,
    secondary,
    typeBadge,
    disabled = false,
    onClick,
}: BankPickerItemProps) {
    const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
        id: `picker:${sourceId}`,
        data: { role: "picker", sourceId, label: primary, badge: typeBadge } satisfies ActiveData,
        disabled,
    })

    let itemCls = "cursor-grab hover:border-primary "
    if (isDragging) itemCls = itemCls + "opacity-60"
    if (disabled) itemCls = "opacity-50"

    return (
        <li
            ref={setNodeRef}
            onPointerDown={(event) => listeners?.onPointerDown?.(event)}
            {...attributes}
            // The add button is the row's tab stop and owns Enter: dnd-kit's
            // keyboard activator would swallow it on the way up.
            tabIndex={-1}
            className={
                "rounded-md border border-border bg-background text-sm " + itemCls
            }
        >
            <button
                type="button"
                onClick={onClick}
                disabled={disabled}
                aria-label={`Thêm vào nhóm: ${primary}`}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed"
            >
                <GripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <MathText className="min-w-0 flex-1 truncate" text={primary} />
                {secondary && (
                    <span className="shrink-0 text-xs text-muted-foreground">{secondary}</span>
                )}
                {typeBadge && (
                    <Badge variant="outline" className="shrink-0">
                        {typeBadge}
                    </Badge>
                )}
            </button>
        </li>
    )
}
