import { describe, expect, it } from "vitest";
import {
  instructionHtml,
  instructionPlainText,
  storedInstruction,
} from "@shared/instructionText";

describe("instruction storage", () => {
  it("keeps paragraphs and bold as plain text", () => {
    const text = "Write **ONE WORD** & a number.\n\nNB A < B";
    expect(storedInstruction(instructionHtml(text))).toBe(text);
  });

  it("keeps anything richer as HTML", () => {
    const html = '<p>Look at the diagram.</p><img src="/uploads/images/a.png">';
    expect(storedInstruction(html)).toBe(html);
    expect(instructionHtml(html)).toBe(html);
    expect(instructionPlainText(html)).toBe("Look at the diagram.");
  });
});
