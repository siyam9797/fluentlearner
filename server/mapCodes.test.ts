import { describe, expect, it } from "vitest";
import {
  answerLabel,
  isAnswerCorrect,
  joinPrompt,
  optionEntries,
  splitPrompt,
} from "@shared/mock";

describe("map labelling with its own codes", () => {
  const list = [
    "CL. Computer Laboratory",
    "L. Library",
    "SAR. Self Access Room",
  ];

  it("uses the codes as the answers", () => {
    expect(optionEntries("map_labeling", list).map(e => e.key)).toEqual([
      "CL",
      "L",
      "SAR",
    ]);
    expect(answerLabel("map_labeling", list, "L")).toBe("L. Library");
    expect(isAnswerCorrect("map_labeling", ["SAR"], "SAR")).toBe(true);
  });

  it("leaves a plain letter map as it was", () => {
    expect(optionEntries("map_labeling", ["A", "B"]).map(e => e.key)).toEqual([
      "A",
      "B",
    ]);
    expect(answerLabel("map_labeling", ["A", "B"], "B")).toBe("B");
  });
});

describe("a choice question's picture", () => {
  it("is stored with the prompt and read back", () => {
    const prompt = joinPrompt("What does it look like?", "/uploads/a.png");
    expect(splitPrompt(prompt)).toEqual({
      text: "What does it look like?",
      picture: "/uploads/a.png",
    });
    // The server trims prompts, which removes the line break before a lone picture.
    expect(splitPrompt(joinPrompt("", "/uploads/a.png").trim()).picture).toBe(
      "/uploads/a.png"
    );
    expect(splitPrompt("No picture").picture).toBe("");
  });
});
