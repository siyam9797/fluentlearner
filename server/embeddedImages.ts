/**
 * Images pasted into the test editor point at other sites (or carry their data inline). When a
 * test is saved they are copied into our uploads, and the HTML is pointed at our copy.
 */
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import fs from "node:fs/promises";
import { BlockList, isIP } from "node:net";
import path from "node:path";
import sharp from "sharp";
import { ENV } from "./_core/env";
import { optimizeUploadedImage } from "./imageOptimizer";
import { storagePutNamed } from "./storage";

const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

/** What sharp reports → the extension we store. SVG is left out: it can carry scripts. */
const EXTENSIONS: Record<string, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  gif: "gif",
  heif: "avif",
};

// A pasted link must not make the server read from itself or its private network.
const privateAddresses = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const)
  privateAddresses.addSubnet(network, prefix, "ipv4");
privateAddresses.addAddress("::", "ipv6");
privateAddresses.addAddress("::1", "ipv6");
privateAddresses.addSubnet("fc00::", 7, "ipv6");
privateAddresses.addSubnet("fe80::", 10, "ipv6");

async function assertPublicHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [{ address: host }]
    : await lookup(host, { all: true });
  for (const { address } of addresses) {
    if (privateAddresses.check(address, isIP(address) === 6 ? "ipv6" : "ipv4"))
      throw new Error("Private address");
  }
}

async function download(source: string, fetcher: typeof fetch) {
  let url = new URL(source);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (url.protocol !== "http:" && url.protocol !== "https:")
      throw new Error("Unsupported link");
    await assertPublicHost(url);
    const response = await fetcher(url, { redirect: "manual", signal });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body) throw new Error("Download failed");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_BYTES) throw new Error("Image too large");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new Error("Too many redirects");
}

function decodeDataUrl(source: string) {
  const match = /^data:image\/[\w.+-]+;base64,([\s\S]+)$/i.exec(source);
  if (!match) throw new Error("Unsupported image data");
  const buffer = Buffer.from(match[1]!, "base64");
  if (buffer.length > MAX_BYTES) throw new Error("Image too large");
  return buffer;
}

/** The picture's own file name, without its extension. Inline image data has none. */
function originalName(source: string) {
  if (/^data:/i.test(source)) return "";
  const last = new URL(source).pathname.split("/").pop() ?? "";
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // A badly encoded link keeps its name as written.
  }
  return name
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .replace(/^pasted-/i, "")
    .slice(0, 70);
}

/** The URL of this exact picture if it is already stored under this name (or name-1, …). */
async function findStored(base: string, extension: string, data: Buffer) {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const name = `${base}${attempt ? `-${attempt}` : ""}.${extension}`;
    const existing = await fs
      .readFile(path.resolve(ENV.uploadDir, "images", name))
      .catch(() => null);
    if (!existing) return null;
    if (existing.equals(data))
      return `${ENV.publicUploadUrl.replace(/\/$/, "")}/images/${name}`;
  }
  return null;
}

async function storeImage(source: string, fetcher: typeof fetch) {
  const buffer = /^data:/i.test(source)
    ? decodeDataUrl(source)
    : await download(source, fetcher);
  const { format } = await sharp(buffer).metadata();
  const extension = format && EXTENSIONS[format];
  if (!extension) throw new Error("Not a supported image");
  // Keeps the original name; a picture without one is named by its content.
  const base = `pasted-${
    originalName(source) ||
    createHash("sha256").update(buffer).digest("hex").slice(0, 16)
  }`;
  const data = Buffer.from(
    (await optimizeUploadedImage(buffer, extension)) as Buffer
  );
  const existing = await findStored(base, extension, data);
  if (existing) return existing;
  const { url } = await storagePutNamed(
    "images",
    `${base}.${extension}`,
    buffer
  );
  return url;
}

const IMAGE_SRC = /(<img\b[^>]*?\ssrc=")([^"]*)(")/gi;
/** Anything that isn't already a path on our own site. */
const isOutside = (src: string) => !/^\/(?!\/)/.test(src);
const unescapeAttribute = (value: string) =>
  value.replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/**
 * Returns a localiser for one save. It takes rich-text HTML, or the JSON that holds a
 * question layout's HTML. An image that can't be copied keeps its link and is counted.
 */
export function createImageLocalizer(fetcher: typeof fetch = fetch) {
  const stored = new Map<string, Promise<string | null>>();
  const failed = new Set<string>();

  const copy = (source: string) => {
    let result = stored.get(source);
    if (!result) {
      result = storeImage(
        source.startsWith("//") ? `https:${source}` : source,
        fetcher
      ).catch(error => {
        console.warn(
          `[Images] Could not copy ${source.slice(0, 200)}:`,
          error instanceof Error ? error.message : error
        );
        failed.add(source);
        return null;
      });
      stored.set(source, result);
    }
    return result;
  };

  const localizeHtml = async (html: string) => {
    const urls = new Map<string, string>();
    // One at a time, so a page full of pictures doesn't flood the server.
    for (const [, , src] of html.matchAll(IMAGE_SRC)) {
      if (!src || !isOutside(src)) continue;
      const url = await copy(unescapeAttribute(src));
      if (url) urls.set(src, url);
    }
    return html.replace(
      IMAGE_SRC,
      (tag, before: string, src: string, after: string) =>
        urls.has(src) ? `${before}${urls.get(src)}${after}` : tag
    );
  };

  const walk = async (value: unknown): Promise<unknown> => {
    if (typeof value === "string") return localizeHtml(value);
    if (Array.isArray(value)) {
      const items = [];
      for (const item of value) items.push(await walk(item));
      return items;
    }
    if (value && typeof value === "object") {
      const entries = [];
      for (const [key, item] of Object.entries(value))
        entries.push([key, await walk(item)]);
      return Object.fromEntries(entries);
    }
    return value;
  };

  return {
    async localize(text: string | null | undefined) {
      if (!text || !/<img\b/i.test(text)) return text;
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return localizeHtml(text);
      }
      return JSON.stringify(await walk(json));
    },
    failedCount: () => failed.size,
  };
}
