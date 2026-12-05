import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ENV } from "./_core/env";
import { createImageLocalizer } from "./embeddedImages";

const originalDir = ENV.uploadDir;
let dir: string;
let png: Buffer;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "pasted-"));
  ENV.uploadDir = dir;
  png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#123456" },
  })
    .png()
    .toBuffer();
});

afterAll(async () => {
  ENV.uploadDir = originalDir;
  await fs.rm(dir, { recursive: true, force: true });
});

// A literal public address, so the test needs no DNS.
const remote = "https://93.184.216.34/a.png?x=1&amp;y=2";
const serving = () =>
  vi.fn(
    async () => new Response(new Uint8Array(png))
  ) as unknown as typeof fetch;

describe("pasted images", () => {
  it("copies outside and inline images into uploads", async () => {
    const fetcher = serving();
    const images = createImageLocalizer(fetcher);
    const inline = `data:image/png;base64,${png.toString("base64")}`;
    const html = await images.localize(
      `<p>Hi</p><img src="${remote}" alt=""><img src="${inline}"><img src="/uploads/images/own.png">`
    );
    const sources = Array.from(html!.matchAll(/src="([^"]*)"/g), m => m[1]!);
    // The original name is kept; inline data has none, so it is named by content.
    expect(sources[0]).toBe("/uploads/images/pasted-a.png");
    expect(sources[1]).toMatch(/^\/uploads\/images\/pasted-[0-9a-f]{16}\.png$/);
    expect(sources[2]).toBe("/uploads/images/own.png");
    // The same picture pasted again is not stored twice.
    const again = await createImageLocalizer(serving()).localize(
      `<img src="${remote}">`
    );
    expect(again).toBe('<img src="/uploads/images/pasted-a.png">');
    expect(await fs.readdir(path.join(dir, "images"))).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(images.failedCount()).toBe(0);
  });

  it("rewrites HTML held inside a question layout's JSON", async () => {
    const images = createImageLocalizer(serving());
    const result = await images.localize(
      JSON.stringify([{ id: 1, html: `<img src="${remote}">` }])
    );
    expect(JSON.parse(result!)[0].html).toContain(
      'src="/uploads/images/pasted-'
    );
  });

  it("keeps the link and counts it when an image can't be copied", async () => {
    const fetcher = serving();
    const images = createImageLocalizer(fetcher);
    const html = `<img src="http://127.0.0.1/secret.png"><img src="file:///tmp/a.png">`;
    expect(await images.localize(html)).toBe(html);
    expect(images.failedCount()).toBe(2);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
