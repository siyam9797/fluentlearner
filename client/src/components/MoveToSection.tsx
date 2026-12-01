"use client";

import { createContext, useContext } from "react";
import AdminSelect from "@/components/AdminSelect";

export type MoveTargets = {
  options: { index: number; label: string; blocker: string | null }[];
  move: (index: number) => void;
};

/** Where the surrounding question card can be moved; unset outside the question builder. */
export const MoveTargetsContext = createContext<MoveTargets | null>(null);

/** “Move to…” menu in a question card's header. */
export default function MoveToSection() {
  const targets = useContext(MoveTargetsContext);
  if (!targets?.options.length) return null;
  return (
    <AdminSelect
      value=""
      size="sm"
      className="w-auto min-w-[130px]"
      aria-label="Move these questions to"
      onChange={event => {
        if (event.target.value) targets.move(Number(event.target.value));
      }}
    >
      <option value="">Move to…</option>
      {targets.options.map(({ index, label, blocker }) => (
        <option key={index} value={index} disabled={!!blocker}>
          {blocker ? `${label} — ${blocker}` : label}
        </option>
      ))}
    </AdminSelect>
  );
}
