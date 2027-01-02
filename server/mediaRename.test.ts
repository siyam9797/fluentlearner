import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ENV } from "./_core/env";
import { renameMediaFile } from "./media";

const updates: { table: unknown; values: Record<string, unknown> }[] = [];

vi.mock("./db", () => ({
  getDb: async () => ({
    transaction: async (run: (tx: unknown) => Promise<void>) =>
      run({
        update: (table: unknown) => ({
          set: (values: Record<string, unknown>) => ({
            where: async () => void updates.push({ table, values }),
          }),
        }),
      }),
  }),
}));

const originalDir = ENV.uploadDir;
let dir: string;
const at = (name: string) => path.join(dir, "images", name);

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "rename-"));
  ENV.uploadDir = dir;
  await fs.mkdir(path.join(dir, "images"));
  await fs.writeFile(at("pasted-123.png"), "one");
  await fs.writeFile(at("taken.png"), "two");
});

afterAll(async () => {
  ENV.uploadDir = originalDir;
  await fs.rm(dir, { recursive: true, force: true });
});

describe("renaming media", () => {
  it("renames the file, keeps its extension and updates what points at it", async () => {
    const result = await renameMediaFile(
      "/uploads/images/pasted-123.png",
      "US jobs chart.png"
    );
    expect(result).toEqual({
      key: "images/US-jobs-chart.png",
      url: "/uploads/images/US-jobs-chart.png",
      name: "US-jobs-chart.png",
    });
    expect(await fs.readFile(at("US-jobs-chart.png"), "utf8")).toBe("one");
    await expect(fs.stat(at("pasted-123.png"))).rejects.toThrow();
    expect(updates.length).toBeGreaterThan(10);
    expect(
      updates.some(u =>
        Object.values(u.values).includes("/uploads/images/US-jobs-chart.png")
      )
    ).toBe(true);
  });

  it("never overwrites a file or accepts an empty name", async () => {
    await expect(
      renameMediaFile("/uploads/images/US-jobs-chart.png", "taken")
    ).rejects.toThrow("already exists");
    expect(await fs.readFile(at("taken.png"), "utf8")).toBe("two");
    await expect(
      renameMediaFile("/uploads/images/US-jobs-chart.png", "  . ")
    ).rejects.toThrow("Enter a file name");
    await expect(renameMediaFile("../secret.png", "x")).rejects.toThrow();
  });

  it("refuses to rename a speaking recording, however the folder is spelled", async () => {
    const recording = path.join(dir, "speaking", "12-34-abc.webm");
    await fs.mkdir(path.dirname(recording), { recursive: true });
    await fs.writeFile(recording, "voice");
    const before = updates.length;
    for (const address of [
      "/uploads/speaking/12-34-abc.webm",
      "speaking/12-34-abc.webm",
      "Speaking/12-34-abc.webm",
    ])
      await expect(renameMediaFile(address, "hello")).rejects.toThrow(
        "Speaking recordings cannot be renamed"
      );
    expect(await fs.readFile(recording, "utf8")).toBe("voice");
    expect(updates.length).toBe(before);
  });
});
