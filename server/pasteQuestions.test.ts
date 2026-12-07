import { describe, expect, it } from "vitest";
import {
  listPastedGroups,
  parsePastedQuestions,
} from "../client/src/lib/pasteQuestions";

const sample = `Complete the notes below.

Write ONE WORD AND/OR A NUMBER for each answer.

Children’s Engineering Workshops

Tiny Engineers (ages 4-5)

Activities

Create a cover for an 1 
 so they can drop it from a height without breaking it.
Take part in a competition to build the tallest 2 
.
Make a 3 
 powered by a balloon.
Junior Engineers (ages 6-8)

Activities:

Build model cars, trucks and 4 
 and learn how to program them so they can move.
Take part in a competition to build the longest 5 
 using card and wood.
Create a short 6 
 with special software.
Build, 7 
 and program a humanoid robot.
Cost for a five-week block: £50

Held on 8 
 from 10 am to 11 am

Location

Building 10A, 9 
 Industrial Estate, Grasford

Plenty of 10 
 is available.`;

describe("pasted questions", () => {
  it("reads a whole Listening part", () => {
    const result = parsePastedQuestions(sample);
    if (!("groups" in result)) throw new Error(result.error);
    expect(result.count).toBe(10);
    const [group] = result.groups;
    expect(group.type).toBe("note_completion");
    expect(group.instruction).toBe(
      "Complete the notes below.\n\nWrite **ONE WORD AND/OR A NUMBER** for each answer."
    );
    const box = "<span data-answer-box>[[0]]</span>";
    expect(group.html).toContain("<h3>Children’s Engineering Workshops</h3>");
    expect(group.html).toContain(`the tallest ${box}.</p>`);
    expect(group.html).toContain(`<p>Held on ${box} from 10 am to 11 am</p>`);
    expect(group.html).toContain(
      `<p>Building 10A, ${box} Industrial Estate, Grasford</p>`
    );
    expect(group.html).toContain("<p>Cost for a five-week block: £50</p>");
  });

  it("splits several groups and refuses types it can't read", () => {
    const two = parsePastedQuestions(
      "Questions 1-1\nComplete the form below.\nName: 1\n\nQuestions 2\nComplete the sentences below.\nIt is 2\n."
    );
    expect("groups" in two && two.groups.map(g => g.count)).toEqual([1, 1]);
    expect(
      parsePastedQuestions("Choose the correct letter, A, B or C.")
    ).toHaveProperty("error");
  });

  it("reads multiple choice and map labelling in one paste", () => {
    const result = parsePastedQuestions(`Questions 11-14
Practice this section only
Choose the correct letter, A, B or C.

11 Stevenson’s was founded in
A

1923.
B

1924.
C

1926.
12 What does the speaker say about the company premises?
A

The company has recently moved.
B

The company has no plans to move.
C

The company is going to move shortly.
Questions 13-14
Practice this section only
Label the map below.

Write the correct letter, A-J, next to Questions.

Plan of Stevenson’s site

Cambridge IELTS 15 Academic Listening Test 4 - 15 - 20

 
A\tB\tC\tD\tE\tF\tG\tH\tI\tJ
13 coffee room\t\t\t
14 warehouse\t\t`);
    if (!("groups" in result)) throw new Error(result.error);
    expect(result.count).toBe(4);
    const [choice, map] = result.groups;
    expect(choice).toMatchObject({
      type: "one_choice",
      instruction: "Choose the correct letter, A, B or C.",
      questions: [
        {
          prompt: "Stevenson’s was founded in",
          options: ["1923.", "1924.", "1926."],
        },
        {
          options: expect.arrayContaining(["The company has recently moved."]),
        },
      ],
    });
    expect(map.type).toBe("map_labeling");
    if (!("questions" in map)) throw new Error("expected questions");
    expect(map.questions.map(q => q.prompt)).toEqual([
      "coffee room",
      "warehouse",
    ]);
    expect(map.questions[0].options).toHaveLength(10);
  });

  it("reads Choose TWO and True/False/Not Given", () => {
    const result = parsePastedQuestions(
      "Questions 1-2\nChoose TWO letters, A-E.\nWhich TWO things?\nA\n\none\nB\n\ntwo\nC\n\nthree\nQuestions 3-4\nDo the following statements agree with the information?\nTRUE if it agrees\n3 First.\nTRUE\nFALSE\n4 Second."
    );
    if (!("groups" in result)) throw new Error(result.error);
    expect(result.count).toBe(4);
    expect(result.groups.map(group => group.type)).toEqual([
      "two_choices",
      "tfng",
    ]);
  });

  it("reads matching, with or without its box of options", () => {
    const head =
      "Questions 15-17\nWhat is said about each school?\nChoose THREE answers from the box and write the correct letter, A-D, next to Questions.\n";
    const items = "15 Hill School\n16 Park School\n17 Lake School";
    const bare = parsePastedQuestions(head + items);
    if (!("groups" in bare)) throw new Error(bare.error);
    expect(bare.groups[0]).toMatchObject({ type: "matching", count: 3 });
    if (!("questions" in bare.groups[0])) throw new Error("expected questions");
    expect(bare.groups[0].questions[0]).toEqual({
      prompt: "Hill School",
      options: ["", "", "", ""],
    });
    const boxed = parsePastedQuestions(
      `${head}A\n\nacting\nB\n\ncycling\nC\n\nmusic\nD\n\nart\n${items}`
    );
    expect(boxed).toMatchObject({
      count: 3,
      groups: [
        {
          questions: [
            { options: ["acting", "cycling", "music", "art"] },
            {},
            {},
          ],
        },
      ],
    });
  });

  it("reads Reading's Which section contains…?", () => {
    const result = parsePastedQuestions(
      "Questions 14-15\nPractice this section only\nThe passage has seven sections, A-G.\n\nWhich section contains the following information?\n\nNB   You may use any letter more than once.\n\nA\tB\tC\tD\tE\tF\tG\n14 a reference to costs\t\t\n15 an example of success\t\t"
    );
    if (!("groups" in result)) throw new Error(result.error);
    const [group] = result.groups;
    expect(group.type).toBe("matching_information");
    expect(group.instruction).toBe(
      "The passage has seven sections, A-G.\n\nWhich section contains the following information?\n\nNB   You may use any letter more than once."
    );
    if (!("questions" in group)) throw new Error("expected questions");
    expect(group.questions.map(q => q.prompt)).toEqual([
      "a reference to costs",
      "an example of success",
    ]);
    expect(group.questions[0].options).toEqual([..."ABCDEFG"]);
  });

  it("drops the drag-and-drop placeholders and keeps bullet lists", () => {
    const result = parsePastedQuestions(
      "Complete the summary below.\nThe bedrock myth\nSkyscrapers are absent from\n36\nDrop answer here\n. This is not\n37\nDrop answer here\n, said Barr."
    );
    if (!("groups" in result)) throw new Error(result.error);
    expect(result.count).toBe(2);
    const box = "<span data-answer-box>[[0]]</span>";
    const [group] = listPastedGroups(result.groups, [
      "Skyscrapers are absent from 36 Drop answer here. This is not 37 Drop answer here, said Barr.",
    ]);
    expect("html" in group && group.html).toBe(
      `<h3>The bedrock myth</h3><ul><li><p>Skyscrapers are absent from ${box}. This is not ${box}, said Barr.</p></li></ul>`
    );
  });
});

describe("short answer questions", () => {
  it("adds an answer box after each numbered question", () => {
    const result = parsePastedQuestions(`Answer the questions below.

Choose NO MORE THAN TWO WORDS from the passage for each answer.

11 What type of mineral were the Dolaucothi mines in Wales built to extract?
12 In addition to the patron, whose name might be carved onto a tunnel?
13 What part of Seleuceia Pieria was the Çevlik tunnel built to protect?`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(3);
    const group = result.groups[0]!;
    expect(group.type).toBe("short_answers");
    const html = (group as { html: string }).html;
    expect(html).toContain(
      "<p>What type of mineral were the Dolaucothi mines in Wales built to extract? <span data-answer-box>[[0]]</span></p>"
    );
    expect(html).not.toContain("11 What");
  });
});

describe("diagram labelling with written answers", () => {
  it("makes one empty question per numbered gap", () => {
    const result = parsePastedQuestions(`Label the diagrams below.

Choose ONE WORD ONLY from the passage for each answer.

The Persian Qanat Method

1 
to direct
the tunnelling
water runs into a 2 
used by local people
vertical shafts to remove earth and for 3 
Cross-section of a Roman Qanat Shaft
4 
made of wood or stone
5 
attached to the plumb line
handholds and footholds used for 6 
1
2
3
4
5
6`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(6);
    const group = result.groups[0] as {
      type: string;
      questions: { prompt: string; options: string[] }[];
      instruction: string;
    };
    expect(group.type).toBe("diagram_labeling");
    expect(group.questions).toHaveLength(6);
    expect(group.questions[0]).toEqual({ prompt: "", options: [] });
    expect(group.instruction).toContain("**ONE WORD ONLY**");
  });
});

describe("sentence endings, summary and choice sets in one paste", () => {
  const text = `Questions 27-29
Practice this section only
Complete each sentence with the correct ending, A-F, below.

Write the correct letter, A-F.

• In fairy tales, details of the plot
27
Drop answer here
• Insights into the development of fairy tales
28
Drop answer here
• All the fairy tales analysed by Tehrani
29
Drop answer here
Drag an option into a blank, or click an option and then a blank.
Questions 30-31
Practice this section only
Complete the summary using the list of words, A-I, below.

Write the correct letter, A-I.

Phylogenetic analysis of Little Red Riding Hood

Tehrani used techniques to find out if 
30
Drop answer here
 existed among 58 stories. He found that some 
31
Drop answer here
 changed over time.
Questions 32-33
Practice this section only
Choose the correct letter, A, B, C or D.

Write the correct letter.

32 What method did Tehrani use?
A

He compared oral and written forms.
B

He looked at many forms of one story.
C

He looked at unrelated stories.
D

He contrasted fairy tales with living creatures.
33 Why does Tehrani refer to Chinese tales?
A

to show a theory is incorrect
B

to suggest crime is global
C

to imply all tales have one meaning
D

to add more evidence`;

  it("reads all three sets", () => {
    const result = parsePastedQuestions(text);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(7);
    expect(result.groups.map(group => group.type)).toEqual([
      "matching_sentence_endings",
      "summary_completion",
      "one_choice",
    ]);
    const endings = result.groups[0] as {
      questions: { prompt: string; options: string[] }[];
    };
    expect(endings.questions[0]!.prompt).toBe(
      "In fairy tales, details of the plot"
    );
    expect(endings.questions[0]!.options).toHaveLength(6);
    const summary = result.groups[1] as { html: string; instruction: string };
    expect(summary.html.startsWith("<h3>Phylogenetic")).toBe(true);
    expect(summary.instruction).toContain("Write the correct letter, A-I.");
  });
});

describe("True / False / Not Given introduced by its key", () => {
  it("reads the statements and ignores the printed options", () => {
    const result = parsePastedQuestions(`Questions 9-10
Practice this section only
Write

TRUE               if the statement agrees with the information

FALSE              if the statement contradicts the information

NOT GIVEN    if there is no information on this

9 In 1887, HM Ashley had the fastest bottle-producing machine that existed at the time.
A

TRUE
B

FALSE
C

NOT GIVEN
10 Michael Owens was hired by a large US company to design a machine for them.
A

TRUE
B

FALSE
C

NOT GIVEN`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(2);
    const group = result.groups[0] as {
      type: string;
      questions: { prompt: string; options: string[] }[];
      instruction: string;
    };
    expect(group.type).toBe("tfng");
    expect(group.questions.map(question => question.prompt)).toEqual([
      "In 1887, HM Ashley had the fastest bottle-producing machine that existed at the time.",
      "Michael Owens was hired by a large US company to design a machine for them.",
    ]);
    expect(group.instruction).toContain("TRUE");
  });
});

describe("notes lines that end in a gap", () => {
  it("starts a new line when the next one begins with a capital or a number", () => {
    const result = parsePastedQuestions(`Complete the notes below.

Choose ONE WORD ONLY from the passage for each answer.

Early humans made the sharp points of their 1 
4000 BC: 2 
 made of stone were coated in glass.`);
    if ("error" in result) throw new Error(result.error);
    const html = (result.groups[0] as { html: string }).html;
    expect(html).toContain(
      "their <span data-answer-box>[[0]]</span></p><p>4000 BC:"
    );
    expect(html).toContain("<span data-answer-box>[[0]]</span> made of stone");
  });
});

describe("lettered choice sets and printed word lists", () => {
  const text = `Questions 14-15
Practice this section only
Write the correct letter, A, B, C or D.

14 What did the 2006 discovery of the animal bone reveal about the lynx?
A

Its physical appearance was very distinctive.
B

Its extinction was linked to the spread of farming.
C

It vanished from Britain several thousand years ago.
D

It survived in Britain longer than was previously thought.
15 What point does the writer make in the third paragraph?
A

Their presence can increase biodiversity.
B

They may cause damage to local ecosystems.
C

Their behaviour can alter.
D

They should be reintroduced only to native areas.
Questions 16-17
Practice this section only
Complete the summary using the list of words and phrases A-F below.

Write the correct letter, A-F.

A     trees\tB     endangered species\tC     hillsides
D     wild animals\tE     humans\tF     farm animals
Reintroducing the lynx to Britain

There is no evidence that the lynx has ever put 
16
Drop answer here
 in danger, and it would reduce the numbers of certain 
17
Drop answer here
 in recent decades.

Drag an option into a blank, or click an option and then a blank.`;

  it("reads the choices and takes the word list out of the text", () => {
    const result = parsePastedQuestions(text);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(4);
    expect(result.groups[0]!.type).toBe("one_choice");
    const summary = result.groups[1] as {
      html: string;
      options?: string[];
      instruction: string;
    };
    expect(summary.options).toEqual([
      "trees",
      "endangered species",
      "hillsides",
      "wild animals",
      "humans",
      "farm animals",
    ]);
    expect(summary.html.startsWith("<h3>Reintroducing the lynx")).toBe(true);
    expect(summary.html).not.toContain("hillsides");
    expect(summary.instruction).toContain("Write the correct letter, A-F.");
  });
});

describe("complete each sentence with the correct letter", () => {
  it("is a matching set with the sentences as questions", () => {
    const result = parsePastedQuestions(`Questions 24-25
Practice this section only
Complete each sentence with the correct letter below.

Write the correct letter, A-E.

• The audience’s response to different parts of a film can be controlled
24
Drop answer here
• The feelings and motivations of characters become clear
25
Drop answer here
Drag an option into a blank, or click an option and then a blank.`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(2);
    const group = result.groups[0] as {
      type: string;
      questions: { prompt: string; options: string[] }[];
    };
    expect(group.type).toBe("matching");
    expect(group.questions[1]!.prompt).toBe(
      "The feelings and motivations of characters become clear"
    );
    expect(group.questions[0]!.options).toHaveLength(5);
  });
});

describe("letters A, B or C next to items", () => {
  const text = `Questions 21-23
Practice this section only
Complete the notes below.

Write ONE WORD ONLY for each answer.

What Hazel should analyse about items in newspapers:

what 21 
 the item is on
the writer’s main 22 
the 23 
 the writer may make about the reader
Questions 24-25
Practice this section only
What does Hazel decide to do about each of the following types of articles?

Write the correct letter, A, B or C, next to Questions

Types of articles

• national news item
24
Drop answer here
• editorial
25
Drop answer here`;

  it("keeps notes items apart and reads the matching set", () => {
    const result = parsePastedQuestions(text);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(5);
    const notes = result.groups[0] as { html: string };
    expect(notes.html).toContain(
      "main <span data-answer-box>[[0]]</span></p><p>the <span"
    );
    const matching = result.groups[1] as {
      type: string;
      questions: { prompt: string; options: string[] }[];
      instruction: string;
    };
    expect(matching.type).toBe("matching");
    expect(matching.questions.map(question => question.prompt)).toEqual([
      "national news item",
      "editorial",
    ]);
    expect(matching.questions[0]!.options).toHaveLength(3);
    expect(matching.instruction).toContain("**Types of articles**");
  });
});

describe("choice questions copied without their instruction", () => {
  it("reads numbered questions with lettered options and keeps the title", () => {
    const result =
      parsePastedQuestions(`Information on company volunteering projects

11 How much time for volunteering does the company allow per employee?
A

two hours per week
B

one day per month
C

8 hours per year
12 In feedback almost all employees said that volunteering improved their
A

chances of promotion.
B

job satisfaction.
C

relationships with colleagues.
Questions 13-14
Practice this section only
Choose TWO letters, A-E.

13 14 What TWO things are mentioned about the participants?
A

They were all over 70.
B

They never used their computer.
C

Their phones were old-fashioned.
D

They only used phones for calls.
E

They showed little interest.`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(4);
    const first = result.groups[0] as {
      type: string;
      instruction: string;
      questions: { prompt: string; options: string[] }[];
    };
    expect(first.type).toBe("one_choice");
    expect(first.instruction).toContain(
      "Information on company volunteering projects"
    );
    expect(first.questions).toHaveLength(2);
    expect(first.questions[0]!.options).toEqual([
      "two hours per week",
      "one day per month",
      "8 hours per year",
    ]);
    expect(result.groups[1]!.type).toBe("two_choices");
  });
});

describe("a worked example is not a question", () => {
  it("skips the Example block before question 1", () => {
    const result = parsePastedQuestions(`Questions 1-2
Practice this section only
Choose the correct letter, A, B or C.

Free activities in the Burnham area

Example
The caller wants to find out about events on

A   27 June.

B   28 June.

C   29 June.

1 The ‘Family Welcome’ event in the art gallery begins at
A

10 am.
B

10.30 am.
C

2 pm.
2 The film that is now shown is about
A

sculpture.
B

painting.
C

ceramics.`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(2);
    const group = result.groups[0] as {
      instruction: string;
      questions: { prompt: string; options: string[] }[];
    };
    expect(group.questions.map(question => question.prompt)).toEqual([
      "The ‘Family Welcome’ event in the art gallery begins at",
      "The film that is now shown is about",
    ]);
    expect(group.instruction).toContain("Free activities in the Burnham area");
    expect(group.instruction).not.toContain("27 June");
  });
});

describe("letters A, B, C or D next to items with a drop slot", () => {
  it("is a matching set, not a choice set", () => {
    const result = parsePastedQuestions(`Questions 16-17
Practice this section only
Which dolphin does Alice make each of the following comments about?

Write the correct letter, A, B, C or D, next to questions

Dolphins

Comments

• It has not been seen this year.
16
Drop answer here
• It is photographed more than the others.
17
Drop answer here
Drag an option into a blank, or click an option and then a blank.`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(2);
    const group = result.groups[0] as {
      type: string;
      questions: { prompt: string; options: string[] }[];
    };
    expect(group.type).toBe("matching");
    expect(group.questions[0]!.prompt).toBe("It has not been seen this year.");
    expect(group.questions[0]!.options).toHaveLength(4);
  });
});

describe("plan labelling with written answers", () => {
  it("makes one empty plan_labeling question per numbered gap", () => {
    const result = parsePastedQuestions(`Questions 12-14
Practice this section only
Label the plan below.

Write NO MORE THAN TWO WORDS for each answer.

Agricultural Park
Rare Breeds Section
Grazing Area
12
Area
Experimental Crops Area
The 13
Marsh
14
Area
12
13
14`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(3);
    const group = result.groups[0] as {
      type: string;
      questions: { prompt: string; options: string[] }[];
      instruction: string;
    };
    expect(group.type).toBe("plan_labeling");
    expect(group.questions).toHaveLength(3);
    expect(group.questions[0]).toEqual({ prompt: "", options: [] });
    expect(group.instruction).toContain("**NO MORE THAN TWO WORDS**");
  });
});

describe("complete the diagram", () => {
  it("is a written diagram with one question per number", () => {
    const result = parsePastedQuestions(`Questions 23-25
Practice this section only
Complete the diagram below.

Write ONE WORD AND/OR A NUMBER for each answer.

Global Satellite
Meteorological station information is analysed
Float dropped into ocean and
23
by satellite
Average distance travelled:
24
Float records changes in salinity and
25
23
24
25`);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(3);
    const group = result.groups[0] as {
      type: string;
      instruction: string;
      questions: { prompt: string; options: string[] }[];
    };
    expect(group.type).toBe("diagram_labeling");
    expect(group.questions).toHaveLength(3);
    expect(group.instruction).toContain("Complete the diagram below.");
    expect(group.instruction).toContain("**ONE WORD AND/OR A NUMBER**");
  });
});

describe("classification sets", () => {
  const list = `A. Medieval Warm Period

B. Little Ice Age

C. Modern Warm Period

A B C
23 Many Europeans started farming abroad.
24 The cutting down of trees began to affect the climate.
25 Europeans discovered other lands.
26 Changes took place in fishing patterns.`;
  const write = "Write the correct letter A, B or C in boxes 23-26.";

  it.each([
    [
      "Classify the …",
      `Questions 23-26\nClassify the following events as occurring during the\n\n${write}\n\n${list}`,
    ],
    ["no instruction copied", list],
  ])("reads it as matching: %s", (_, text) => {
    const result = parsePastedQuestions(text);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(4);
    const [group] = result.groups;
    expect(group.type).toBe("matching");
    expect("questions" in group && group.questions[0]).toEqual({
      prompt: "Many Europeans started farming abroad.",
      options: ["Medieval Warm Period", "Little Ice Age", "Modern Warm Period"],
    });
  });
});

describe("matching headings", () => {
  const headings = [
    "Ensure the reward system is fair",
    "Match rewards to individuals",
    "Ensure targets are realistic",
    "Link rewards to achievement",
  ];
  const copied = `Questions 14-18
Practice this section only
Reading Passage 2 contains six Key Points.

Choose the correct heading for Key Points TWO to SIX from the list of headings below.

i. ${headings[0]}

ii. ${headings[1]}

iii. ${headings[2]}

iv. ${headings[3]}

i\tii\tiii\tiv
14 Key Point Two\t\t\t\t
15 Key Point Three\t\t\t\t
16 Key Point Four\t\t\t\t
17 Key Point Five\t\t\t\t
18 Key Point Six`;

  it("reads the headings and the paragraphs to match", () => {
    const result = parsePastedQuestions(copied);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(5);
    const [group] = result.groups;
    expect(group.type).toBe("matching_headings");
    expect(group.instruction).toBe(
      "Reading Passage 2 contains six Key Points.\n\nChoose the correct heading for Key Points TWO to SIX from the list of headings below."
    );
    if (!("questions" in group)) throw new Error("no questions");
    expect(group.questions.map(question => question.prompt)).toEqual([
      "Key Point Two",
      "Key Point Three",
      "Key Point Four",
      "Key Point Five",
      "Key Point Six",
    ]);
    expect(group.questions[0].options).toEqual(headings);
  });
});

describe("a long box of responses", () => {
  const responses = Array.from(
    { length: 16 },
    (_, index) => `Response number ${index + 1}.`
  );
  const letter = (index: number) => String.fromCharCode(65 + index);
  const copied = `Questions 9-10
Practice this section only
The box below gives a list of responses A-P to the questionnaire.

Answer the following questions by choosing the correct responses A-P.

${responses.map((text, index) => `${letter(index)}. ${text}`).join("\n\n")}

${responses.map((_, index) => letter(index)).join("\t")}
9 Where were the rainforests?\t\t\t
10 Why are they important?`;

  it("reads all sixteen as matching options", () => {
    const result = parsePastedQuestions(copied);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(2);
    const [group] = result.groups;
    expect(group.type).toBe("matching");
    expect("questions" in group && group.questions[0]).toEqual({
      prompt: "Where were the rainforests?",
      options: responses,
    });
  });
});

describe("a word box separated by |", () => {
  const copied = `Questions 33-35
Practice this section only
Complete the summary below using words from the box.

NB You may use any word more than once.

associations    |    blind    |    deep

hard    |    hundred    |    identical

words

In the experiment described in Part 2, a set of word 33 
 was used to investigate abstract 34 
 in the same way. From the 35 
 volunteers, everyone agreed.`;

  it("reads the words as the summary's list", () => {
    const result = parsePastedQuestions(copied);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(3);
    const [group] = result.groups;
    expect(group.type).toBe("summary_completion");
    expect("html" in group && group.options).toEqual([
      "associations",
      "blind",
      "deep",
      "hard",
      "hundred",
      "identical",
      "words",
    ]);
    expect(group.instruction).toContain("NB You may use any word");
    expect("html" in group && group.html).toContain("In the experiment");
  });
});

describe("matching diagrams", () => {
  const head = `Questions 30-32
Practice this section only
Look at the following diagrams, and the list of types of movement below.

Match each diagram to the type of movement A-E generally assigned to it in the experiment.

Choose the correct letter A-E.

• 
30
Drop answer here
• 
31
Drop answer here
• 
32
Drop answer here
Drag an option into a blank, or click an option and then a blank.`;
  const movements = [
    "steady spinning",
    "jerky movement",
    "rapid spinning",
    "wobbling movement",
    "use of brakes",
  ];

  it.each([
    ["without the option box", head, ["", "", "", "", ""]],
    [
      "with it",
      `${head}\n${movements.map((text, i) => `${"ABCDE"[i]}.\n${text}`).join("\n")}`,
      movements,
    ],
  ])("reads diagram labelling %s", (_, text, options) => {
    const result = parsePastedQuestions(text);
    if ("error" in result) throw new Error(result.error);
    const [group] = result.groups;
    expect(group.type).toBe("diagram_labeling");
    expect("questions" in group && group.questions).toEqual(
      [30, 31, 32].map(number => ({ prompt: `Diagram ${number}`, options }))
    );
  });
});

describe("a table that is a picture", () => {
  const copied = `Questions 24-26
Practice this section only
Complete the vertical axis on the table below.

Choose NO MORE THAN THREE WORDS from Reading Passage 2 for each answer.



24 
25 
26`;

  it("reads written answers to fill in beside the image", () => {
    const result = parsePastedQuestions(copied);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(3);
    const [group] = result.groups;
    expect(group.type).toBe("diagram_labeling");
    expect(group.instruction).toContain("Complete the vertical axis");
    expect("questions" in group && group.questions[0]).toEqual({
      prompt: "",
      options: [],
    });
  });
});

describe("sentences completed from a list of phrases", () => {
  const copied = `Questions 22-24
Practice this section only
Choose ONE phrase from the list of phrases A—J below to complete each of the following sentences.

• Passive smoking ...
22
Drop answer here
• Compared with a non-smoker, a smoker ...
23
Drop answer here
• The American Medical Association ...
24
Drop answer here
Drag an option into a blank, or click an option and then a blank.`;

  it("reads matching sentence endings with ten options to type", () => {
    const result = parsePastedQuestions(copied);
    if ("error" in result) throw new Error(result.error);
    const [group] = result.groups;
    expect(group.type).toBe("matching_sentence_endings");
    if (!("questions" in group)) throw new Error("no questions");
    expect(group.questions.map(question => question.prompt)).toEqual([
      "Passive smoking ...",
      "Compared with a non-smoker, a smoker ...",
      "The American Medical Association ...",
    ]);
    expect(group.questions[0].options).toHaveLength(10);
  });
});

describe("sentences under only a word limit", () => {
  const copied = `Questions 36-39
Practice this section only
Choose ONE OR TWO WORDS from Reading Passage 3 for each answer.

A new headmaster who enlarges his office is using the office as a 36 
The graduation ceremony in many universities is an important 37 
The wig which judges wear in UK courts is a 38 
The parents of students in a school are part of the headmaster's 39 `;

  it("reads one sentence with one gap per line", () => {
    const result = parsePastedQuestions(copied);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(4);
    const [group] = result.groups;
    expect(group.type).toBe("sentence_completion");
    expect(group.instruction).toContain("**ONE OR TWO WORDS**");
    expect("html" in group && group.html.match(/<p>/g)).toHaveLength(4);
  });
});

describe("statements completed with the best ending", () => {
  const copied = `Questions 38-40
Practice this section only
Complete each of the following statements with the best ending from the box below.

• It has been established that social tension increases significantly during ...
38
Drop answer here
• Research has shown that a hamster’s bodyweight increases according to its exposure to
39
Drop answer here
• Animals cope with changing weather because they are influenced by...
40
Drop answer here
Drag an option into a blank, or click an option and then a blank.`;

  it("reads matching sentence endings", () => {
    const result = parsePastedQuestions(copied);
    if ("error" in result) throw new Error(result.error);
    expect(result.count).toBe(3);
    const [group] = result.groups;
    expect(group.type).toBe("matching_sentence_endings");
    expect(group.instruction).toBe(
      "Complete each of the following statements with the best ending from the box below."
    );
    expect("questions" in group && group.questions[1].prompt).toBe(
      "Research has shown that a hamster’s bodyweight increases according to its exposure to"
    );
  });
});
