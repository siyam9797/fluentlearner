import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENV } from "./_core/env";
import { storagePut, storagePutNamed } from "./storage";

const originalDir = ENV.uploadDir;
let dir: string;
/** What this machine gives a file saved with no special permissions. */
let usual: number;

const mode = async (key: string) =>
  (await fs.stat(path.join(dir, key))).mode & 0o777;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "storage-"));
  ENV.uploadDir = dir;
  await fs.writeFile(path.join(dir, "usual"), "x");
  usual = await mode("usual");
});

afterAll(async () => {
  ENV.uploadDir = originalDir;
  await fs.rm(dir, { recursive: true, force: true });
});

describe("who can read a saved upload", () => {
  it("lets only the account running the app read a speaking recording", async () => {
    // The address `uploadRecording` saves to.
    const { key, url } = await storagePut(
      "uploads/speaking/12-34-abc.webm",
      Buffer.from("voice")
    );
    expect(url).toBe("/uploads/speaking/12-34-abc.webm");
    expect(await mode(key)).toBe(0o600);
    expect(await fs.readFile(path.join(dir, key), "utf8")).toBe("voice");
  });

  it("does the same for a payment screenshot, however it is saved", async () => {
    const put = await storagePut("payment-screenshots/a.txt", "proof");
    const named = await storagePutNamed(
      "Payment-Screenshots",
      "b.txt",
      "proof"
    );
    expect(await mode(put.key)).toBe(0o600);
    expect(await mode(named.key)).toBe(0o600);
  });

  it("leaves public files as they were", async () => {
    const put = await storagePut("audio/test.mp3", "sound");
    const named = await storagePutNamed("documents", "notes.txt", "notes");
    expect(await mode(put.key)).toBe(usual);
    expect(await mode(named.key)).toBe(usual);
  });
});
