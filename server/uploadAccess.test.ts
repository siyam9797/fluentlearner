import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "../client/src/app/uploads/[...path]/route";
import { ENV } from "./_core/env";

const ROLES = [
  "super_admin",
  "admin",
  "staff",
  "mentor",
  "marketing",
  "sales",
  "student",
];
/** Attempt 12 belongs to this student; the other student has the role but did not make it. */
const OWNER = 501;

vi.mock("./_core/session", () => ({
  sessionService: {
    authenticateRequest: async (request: Request) => {
      const [role, id] = (request.headers.get("x-user") ?? "").split(":");
      if (!role) throw new Error("Not signed in");
      return { role, id: Number(id ?? 1) };
    },
  },
}));

vi.mock("./mockDb", () => ({
  getAttemptUserId: async (attemptId: number) =>
    attemptId === 12 ? OWNER : null,
}));

const FILES = [
  "payment-screenshots/proof.png",
  "speaking/12-34-AbC_-xyz.webm",
  "speaking/13-34-AbC_-xyz.webm",
  "speaking/renamed.webm",
  "images/photo.png",
];

const originalDir = ENV.uploadDir;
let dir: string;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "uploads-"));
  ENV.uploadDir = dir;
  for (const file of FILES) {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), "contents");
  }
});

afterAll(async () => {
  ENV.uploadDir = originalDir;
  await fs.rm(dir, { recursive: true, force: true });
});

function open(file: string, user?: string) {
  return GET(
    new Request(`http://localhost/uploads/${file}`, {
      headers: user ? { "x-user": user } : {},
    }),
    { params: Promise.resolve({ path: file.split("/") }) }
  );
}

/** Which of these people get the file. Everyone else must be refused. */
async function openedBy(file: string) {
  const people = [undefined, ...ROLES, `student:${OWNER}`];
  const opened: string[] = [];
  for (const person of people) {
    const response = await open(file, person);
    if (response.status === 200) {
      opened.push(person ?? "signed out");
      expect(await response.text()).toBe("contents");
    } else expect(response.status).toBe(403);
  }
  return opened;
}

describe("private uploads", () => {
  it("opens payment screenshots only for Super Admin, Admin and Staff", async () => {
    expect(await openedBy("payment-screenshots/proof.png")).toEqual([
      "super_admin",
      "admin",
      "staff",
    ]);
  });

  it("opens a recording for its student and the people who mark it", async () => {
    expect(await openedBy("speaking/12-34-AbC_-xyz.webm")).toEqual([
      "super_admin",
      "admin",
      "staff",
      "mentor",
      `student:${OWNER}`,
    ]);
  });

  it("gives a student nothing else in the recordings folder", async () => {
    const markers = ["super_admin", "admin", "staff", "mentor"];
    // Somebody else's attempt, and a name that no longer says whose it is.
    expect(await openedBy("speaking/13-34-AbC_-xyz.webm")).toEqual(markers);
    expect(await openedBy("speaking/renamed.webm")).toEqual(markers);
    const missing = await open("speaking/99-1-a.webm", `student:${OWNER}`);
    expect(missing.status).toBe(403);
  });

  it("is not fooled by capital letters", async () => {
    for (const file of [
      "Payment-Screenshots/proof.png",
      "SPEAKING/13-34-AbC_-xyz.webm",
    ])
      expect((await open(file)).status).toBe(403);
  });

  it("keeps no copy of a private file and leaves other uploads public", async () => {
    const recording = await open("speaking/12-34-AbC_-xyz.webm", "admin");
    expect(recording.headers.get("cache-control")).toBe("private, no-store");
    const photo = await open("images/photo.png");
    expect(photo.status).toBe(200);
    expect(photo.headers.get("cache-control")).toBe("public, max-age=3600");
  });
});
