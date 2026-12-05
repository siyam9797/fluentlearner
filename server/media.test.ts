import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ENV } from "./_core/env";
import { mockSections } from "./database/schema";
import { listMediaFiles } from "./media";

const section = {
  content: '<p>Hi</p><img src="/uploads/images/passage.png" alt="">',
  questionLayout: JSON.stringify([
    { html: '<img src="/uploads/images/layout.png">' },
  ]),
};

vi.mock("./db", () => ({
  getDb: async () => ({
    select: (columns: object) => ({
      from: async (table: unknown) =>
        table === mockSections && "content" in columns ? [section] : [],
    }),
  }),
}));

const originalDir = ENV.uploadDir;
let dir: string;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "media-"));
  ENV.uploadDir = dir;
  await fs.mkdir(path.join(dir, "images"));
  for (const name of ["passage.png", "layout.png", "spare.png"])
    await fs.writeFile(path.join(dir, "images", name), "x");
});

afterAll(async () => {
  ENV.uploadDir = originalDir;
  await fs.rm(dir, { recursive: true, force: true });
});

describe("media library", () => {
  it("marks images placed in a text editor as in use", async () => {
    const files = await listMediaFiles();
    const inUse = (name: string) =>
      files.find(file => file.key === `images/${name}`)?.inUse;
    expect(inUse("passage.png")).toBe(true);
    expect(inUse("layout.png")).toBe(true);
    expect(inUse("spare.png")).toBe(false);
  });
});
