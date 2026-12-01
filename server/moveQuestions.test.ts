import { describe, expect, it } from "vitest";
import { joinLayoutGroups } from "../client/src/lib/listeningLayout";
import { moveBlocker, moveQuestions } from "../client/src/lib/moveQuestions";
import type { MockQuestionType } from "../shared/mock";

const question = (
  key: string,
  type: MockQuestionType,
  instruction = "",
  options: string[] = []
) => ({ key, type, instruction, options });
const section = (extra = {}) => ({
  questions: [] as ReturnType<typeof question>[],
  content: "",
  questionLayout: "",
  imageUrl: "",
  audioUrl: "a.mp3",
  ...extra,
});
const group = (html: string) => ({
  type: "note_completion",
  instruction: "",
  html,
});
const limit = { limit: 10, needsAudio: true };

describe("moving questions to another part", () => {
  it("takes the questions and their layout group", () => {
    const first = group("<p>[[1]]</p>");
    const second = group("<p>[[2]]</p>");
    const sections = [
      section({
        questions: [
          question("a", "note_completion"),
          question("b", "note_completion"),
        ],
        questionLayout: joinLayoutGroups([first, second]),
      }),
      section({ questions: [question("c", "mcq", "Choose")] }),
    ];
    const [from, to] = moveQuestions(sections, {
      from: 0,
      to: 1,
      keys: ["b"],
      group: 1,
    });
    expect(from.questions.map(q => q.key)).toEqual(["a"]);
    expect(to.questions.map(q => q.key)).toEqual(["c", "b"]);
    expect(from.questionLayout).toBe(joinLayoutGroups([first]));
    expect(to.questionLayout).toContain("[[2]]");
  });

  it("takes the labeling image and removes heading boxes", () => {
    const sections = [
      section({
        questions: [question("a", "map_labeling")],
        content: '<p><span data-answer-box="">[[1]]</span></p><p>Text</p>',
        imageUrl: "map.png",
      }),
      section(),
    ];
    const [from, to] = moveQuestions(
      sections,
      { from: 0, to: 1, keys: ["a"], group: null },
      [1]
    );
    expect(from.imageUrl).toBe("");
    expect(to.imageUrl).toBe("map.png");
    expect(from.content).toBe("<p>Text</p>");
  });

  it("says why a part can't take them", () => {
    const move = { from: 0, to: 1, keys: ["a"], group: null };
    const source = section({ questions: [question("a", "tfng")] });
    const blocker = (target: ReturnType<typeof section>, max = 10) =>
      moveBlocker([source, target], move, { ...limit, limit: max });

    expect(blocker(section())).toBeNull();
    expect(blocker(section({ audioUrl: "" }))).toMatch("audio");
    const taken = section({ questions: [question("b", "mcq")] });
    expect(blocker(taken, 1)).toBe("not enough room");
    const sameType = section({
      questions: [question("b", "tfng", "Do the statements agree?")],
    });
    expect(blocker(sameType)).toMatch("instructions");
  });
});
