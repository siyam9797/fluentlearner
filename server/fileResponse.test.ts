import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileResponse } from "./fileResponse";

let dir: string;
let file: string;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "fl-serve-"));
  file = path.join(dir, "a.mp3");
  await fs.writeFile(file, "0123456789");
});
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

const send = async (headers: Record<string, string> = {}) =>
  fileResponse(
    new Request("http://test/a.mp3", { headers }),
    file,
    await fs.stat(file),
    { contentType: "audio/mpeg", cacheControl: "public, max-age=3600" }
  );

describe("serving uploaded files", () => {
  it("sends the whole file", async () => {
    const response = await send();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Length")).toBe("10");
    expect(await response.text()).toBe("0123456789");
  });

  it.each([
    ["bytes=2-4", "234", "bytes 2-4/10"],
    ["bytes=7-", "789", "bytes 7-9/10"],
    ["bytes=-2", "89", "bytes 8-9/10"],
    ["bytes=5-500", "56789", "bytes 5-9/10"],
  ])("sends part of the file for %s", async (range, body, contentRange) => {
    const response = await send({ range });
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe(contentRange);
    expect(await response.text()).toBe(body);
  });

  it("rejects a range past the end", async () => {
    const response = await send({ range: "bytes=10-" });
    expect(response.status).toBe(416);
  });

  it("answers 304 for an unchanged copy", async () => {
    const etag = (await send()).headers.get("ETag")!;
    const response = await send({ "if-none-match": etag });
    expect(response.status).toBe(304);
  });
});
