import { describe, expect, it } from "vitest";
import { contentStatus } from "@shared/mock";

const section = (over: object = {}) => ({
  content: null,
  imageUrl: null,
  audioUrl: null,
  questions: [],
  ...over,
});
const full = { variant: "academic", format: "full" };

describe("module content indicators", () => {
  it("counts Listening parts with audio, out of four", () => {
    expect(
      contentStatus({ ...full, module: "listening" }, [
        section({ audioUrl: "/uploads/mock-audio/a.mp3" }),
        section(),
      ])
    ).toEqual({ label: "Audio", done: 1, total: 4 });
  });

  it("ignores empty rich text when counting passages", () => {
    expect(
      contentStatus({ ...full, module: "reading" }, [
        section({ content: "<p>Bees</p>" }),
        section({ content: "<p>&nbsp;</p>" }),
        section({ content: '<img src="/x.png">' }),
      ])?.done
    ).toBe(2);
  });

  it("looks for the Writing graph in Task 1 only, and not for General Training", () => {
    const tasks = [section(), section({ content: '<img src="/x.png">' })];
    expect(contentStatus({ ...full, module: "writing" }, tasks)?.done).toBe(0);
    expect(
      contentStatus({ ...full, module: "writing", variant: "general" }, tasks)
    ).toBeNull();
  });

  it("needs a cue card for Speaking Part 2 and worded questions elsewhere", () => {
    expect(
      contentStatus({ ...full, module: "speaking" }, [
        section({ questions: [{ prompt: "Where do you live?" }] }),
        section({ questions: [{ prompt: "" }] }),
        section(),
      ])?.done
    ).toBe(1);
  });
});
