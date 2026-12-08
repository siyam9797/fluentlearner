import { describe, expect, it } from "vitest";
import { answerLabel, isAnswerCorrect, optionEntries } from "@shared/mock";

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
