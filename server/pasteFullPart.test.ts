import { describe, expect, it } from "vitest";
import {
  boldPastedGroups,
  parsePastedQuestions,
} from "../client/src/lib/pasteQuestions";

const choice = (n: number) =>
  `${n} Question ${n}\nA\n\none.\nB\n\ntwo.\nC\n\nthree.`;
const part = `Questions 11-15
Practice this section only
Choose the correct letter, A, B or C.

Minster Park

${[11, 12, 13, 14, 15].map(choice).join("\n")}
Questions 16-18
Practice this section only
What comment does the speaker make about each of the following serving points in the Food Hall?

Choose THREE answers from the box and write the correct letter, A-D, next to Questions.

Comments

Food available at serving points in Food Hall

• World Adventures
16
Drop answer here
• Street Life
17
Drop answer here
• Speedy Italian
18
Drop answer here
Drag an option into a blank, or click an option and then a blank.
Questions 19-20
Practice this section only
Choose TWO letters, A-E.

19 20 Which TWO optional after-school lessons are new?
A

swimming
B

piano
C

acting
D

cycling
E

theatre sound and lighting`;

describe("a whole pasted part", () => {
  it("reads choice, drag-and-drop matching and Choose TWO together", () => {
    const result = parsePastedQuestions(part);
    if (!("groups" in result)) throw new Error(result.error);
    expect(result.count).toBe(10);
    const [one, matching, two] = result.groups;
    expect(one).toMatchObject({
      type: "one_choice",
      count: 5,
      instruction: "Choose the correct letter, A, B or C.\n\n**Minster Park**",
    });
    expect(matching).toMatchObject({
      type: "matching",
      instruction:
        "What comment does the speaker make about each of the following serving points in the Food Hall?\n\nChoose THREE answers from the box and write the correct letter, A-D, next to Questions.\n\n**Comments**\n\n**Food available at serving points in Food Hall**",
      questions: [
        { prompt: "World Adventures" },
        { prompt: "Street Life" },
        { prompt: "Speedy Italian" },
      ],
    });
    expect(two).toMatchObject({
      type: "two_choices",
      count: 2,
      questions: [
        {
          prompt: "Which TWO optional after-school lessons are new?",
          options: [
            "swimming",
            "piano",
            "acting",
            "cycling",
            "theatre sound and lighting",
          ],
        },
      ],
    });
  });

  it("bolds the exam wording and what was bold on the page", () => {
    const result = parsePastedQuestions(part);
    if (!("groups" in result)) throw new Error(result.error);
    const [one, matching, two] = boldPastedGroups(result.groups, [
      "Minster Park",
    ]).map(group => group.instruction);
    expect(one).toBe(
      "Choose the correct letter, **A, B or C**.\n\n**Minster Park**"
    );
    expect(matching).toContain("Choose **THREE** answers");
    expect(matching).toContain("the correct letter, **A-D**,");
    expect(two).toBe("Choose **TWO** letters, **A-E**.");
  });
});
