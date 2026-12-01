/*
 * Text the admin types must not start with a space.
 */

import type { FormEvent } from "react";
import type { EditorView } from "@tiptap/pm/view";

/**
 * `onChangeCapture` for a form: strips leading spaces from any text input or textarea
 * inside it, before the field's own `onChange` reads the value.
 */
export function trimLeadingSpace(event: FormEvent<HTMLElement>) {
  const field = event.target;
  const isText =
    field instanceof HTMLTextAreaElement ||
    (field instanceof HTMLInputElement && field.type === "text");
  if (!isText) return;
  const value = field.value.trimStart();
  if (value === field.value) return;
  const removed = field.value.length - value.length;
  const caret = Math.max(0, (field.selectionStart ?? 0) - removed);
  field.value = value;
  field.setSelectionRange(caret, caret);
}

/** TipTap `handleTextInput`: ignores a space typed at the start of a line. */
export function blockLeadingSpace(
  view: EditorView,
  from: number,
  _to: number,
  text: string
) {
  return !text.trim() && view.state.doc.resolve(from).parentOffset === 0;
}
