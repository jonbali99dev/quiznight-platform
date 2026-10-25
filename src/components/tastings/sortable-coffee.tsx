"use client";
import type { ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";

export function SortableCoffee({
  id,
  label,
  color,
  movable,
  children,
}: {
  id: string;
  label: string;
  color: string;
  movable: boolean;
  children: ReactNode;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: !movable });
  return (
    <div
      ref={setNodeRef}
      className="sortable-coffee"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: "relative",
        zIndex: isDragging ? 2 : undefined,
      }}
    >
      {movable && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="icon-button coffee-drag-handle"
          aria-label={`Drag sample ${label} to reorder`}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={17} />
        </button>
      )}
      <details
        className="tasting-coffee-editor"
        style={{ borderLeft: `5px solid ${color}` }}
      >
        {children}
      </details>
    </div>
  );
}
