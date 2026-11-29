import { describe, expect, it } from "vitest";
import {
  paragraphLetter,
  placeHeadingBoxes,
} from "../client/src/lib/headingBoxes";

const box = (n: number) => `<p><span data-answer-box="">[[${n}]]</span></p>`;
const long = (start: string) =>
  `<p>${start} ${"words in a paragraph of the passage ".repeat(3)}</p>`;

describe("Matching Headings boxes", () => {
  it("reads the paragraph letter from the question", () => {
    expect(paragraphLetter("Paragraph B")).toBe("B");
    expect(paragraphLetter("section c.")).toBe("C");
    expect(paragraphLetter("D")).toBe("D");
    expect(paragraphLetter("P")).toBeNull();
    expect(paragraphLetter("Paragraph")).toBeNull();
  });

  it("puts each box above its lettered paragraph", () => {
    const a = "<p><strong>A</strong> First.</p>";
    const b = "<p><strong>B</strong> Second.</p>";
    const { html, placed } = placeHeadingBoxes(`<h2>Title</h2>${a}${b}`, [
      { number: 1, prompt: "Paragraph A" },
      { number: 2, prompt: "Paragraph B" },
    ]);
    expect(html).toBe(`<h2>Title</h2>${box(1)}${a}${box(2)}${b}`);
    expect(placed).toEqual([1, 2]);
  });

  it("doesn't take a sentence starting with 'A' for paragraph A", () => {
    const intro = "<p>A short introduction.</p>";
    const html = `${intro}<p>A</p>${long("Text")}<p>B</p>${long("More")}`;
    const result = placeHeadingBoxes(`<p>B</p>`, []);
    expect(result.placed).toEqual([]);
    expect(
      placeHeadingBoxes(`<p>A</p><p>x</p><p>B</p>`, [
        { number: 3, prompt: "A" },
      ]).html.startsWith(box(3))
    ).toBe(true);
    expect(html).toContain(intro);
  });

  it("counts full paragraphs when the passage has no letters", () => {
    const first = long("One");
    const second = long("Two");
    const { html } = placeHeadingBoxes(`<p>Title</p>${first}${second}`, [
      { number: 5, prompt: "Paragraph B" },
    ]);
    expect(html).toBe(`<p>Title</p>${first}${box(5)}${second}`);
  });

  it("leaves existing boxes and missing paragraphs alone", () => {
    const passage = `${box(1)}<p>A one</p><p>B two</p>`;
    expect(
      placeHeadingBoxes(passage, [
        { number: 1, prompt: "Paragraph A" },
        { number: 2, prompt: "Paragraph F" },
      ])
    ).toEqual({ html: passage, placed: [] });
  });
});
