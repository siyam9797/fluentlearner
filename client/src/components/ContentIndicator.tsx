import { CircleCheck, CircleDashed } from "lucide-react";
import type { ContentStatus } from "@shared/mock";
import { cn } from "@/lib/utils";

/** Whether a module's audio, passages, graph or Speaking questions have been added. */
export default function ContentIndicator({
  status,
  className,
}: {
  status: ContentStatus | null;
  className?: string;
}) {
  if (!status) return null;
  const { label, done, total } = status;
  const complete = done === total;
  const Icon = complete ? CircleCheck : CircleDashed;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium",
        complete ? "text-green-700" : done ? "text-amber-700" : "text-gray-500",
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
      {total === 1
        ? `${label} ${done ? "added" : "missing"}`
        : `${label} ${done}/${total}`}
    </span>
  );
}
