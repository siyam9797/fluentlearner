"use client";

import { useRef, type ReactNode } from "react";
import RichLayoutEditor from "@/components/RichLayoutEditor";
import { renderRichHtml } from "@/lib/richHtml";
import {
  instructionHtml,
  isRichInstruction,
  splitTitles,
  storedInstruction,
} from "@shared/instructionText";

export default function InstructionInput({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  // What the editor last produced: converting `value` back would drop an empty line just typed.
  const last = useRef({ value, html: instructionHtml(value) });
  if (value !== last.current.value)
    last.current = { value, html: instructionHtml(value) };

  return (
    <div className={className}>
      <RichLayoutEditor
        value={last.current.html}
        onChange={html => {
          const stored = storedInstruction(html);
          last.current = { value: stored, html };
          onChange(stored);
        }}
        images
        minHeightClass="min-h-[88px]"
      />
    </div>
  );
}

/** Renders an instruction: **bold** runs of plain text, or the rich editor's content. */
export function formatInstruction(
  instruction: string | null | undefined
): ReactNode[] {
  const { text } = splitTitles(instruction ?? "");
  if (isRichInstruction(text))
    return [
      <div key="rich" className="rich-layout whitespace-normal">
        {renderRichHtml(text)}
      </div>,
    ];
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    /^\*\*[^*]+\*\*$/.test(part) ? (
      <strong key={index} className="font-bold text-ink">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    )
  );
}
