"use client";

import {
  createContext,
  useContext,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

const HandleContext = createContext<ReactNode>(null);

/** The grip of the nearest sortable item; place it anywhere inside the item. */
export function DragHandle() {
  return useContext(HandleContext);
}

export function moveTo<T>(list: T[], from: number, to: number) {
  const copy = [...list];
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}

/**
 * Items reordered by dragging their grip (or with the arrow keys on it). Lists can be nested:
 * each one only reacts to its own drags.
 */
export default function SortableList({
  items,
  onMove,
  label,
  className,
  itemClassName,
}: {
  /** `fixed` items stay at the end and cannot be moved. */
  items: { id: string; node: ReactNode; fixed?: boolean }[];
  onMove: (from: number, to: number) => void;
  /** What one item is, for the grip's name: "question", "question group". */
  label: string;
  className?: string;
  itemClassName?: string;
}) {
  const [from, setFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const movable = items.filter(item => !item.fixed).length;
  const end = () => {
    setFrom(null);
    setOver(null);
  };

  return (
    <div className={className}>
      {items.map((item, index) => {
        // Captured, so a text box or rich editor under the pointer never takes the drop.
        const accept = (event: DragEvent) => {
          if (from === null || item.fixed) return false;
          event.preventDefault();
          event.stopPropagation();
          return true;
        };
        const handle =
          item.fixed || movable < 2 ? null : (
            <button
              type="button"
              draggable
              onDragStart={event => {
                event.stopPropagation();
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-sort", String(index));
                const node = event.currentTarget.closest(
                  "[data-sortable-item]"
                );
                if (node) event.dataTransfer.setDragImage(node, 16, 16);
                setFrom(index);
              }}
              onDragEnd={end}
              onKeyDown={event => {
                const step =
                  event.key === "ArrowUp"
                    ? -1
                    : event.key === "ArrowDown"
                      ? 1
                      : 0;
                if (!step) return;
                event.preventDefault();
                const to = index + step;
                if (to >= 0 && to < movable) onMove(index, to);
              }}
              className="shrink-0 cursor-grab rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-700 active:cursor-grabbing"
              aria-label={`Move ${label} ${index + 1}: drag, or use the up and down arrow keys`}
              title="Drag to reorder"
            >
              <GripVertical className="h-4 w-4" />
            </button>
          );
        return (
          <div
            key={item.id}
            data-sortable-item
            onDragEnterCapture={accept}
            onDragOverCapture={event => {
              if (accept(event)) setOver(index);
            }}
            onDropCapture={event => {
              if (!accept(event)) return;
              if (from !== index) onMove(from!, index);
              end();
            }}
            className={cn(
              "rounded-[var(--radius-control)]",
              itemClassName,
              from === index && "opacity-40",
              from !== null &&
                from !== index &&
                over === index &&
                "outline-2 outline-dashed outline-[var(--admin-primary)]"
            )}
          >
            <HandleContext.Provider value={handle}>
              {item.node}
            </HandleContext.Provider>
          </div>
        );
      })}
    </div>
  );
}
