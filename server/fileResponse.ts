import { createReadStream, type Stats } from "node:fs";
import { Readable } from "node:stream";

/**
 * The part of the file a Range header asks for: null to send the whole file,
 * "unsatisfiable" when it starts past the end. Only single ranges are honoured.
 */
function parseRange(header: string | null, size: number) {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  const [, from, to] = match;
  // "bytes=-500" means the last 500 bytes.
  const start = from ? Number(from) : Math.max(size - Number(to), 0);
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (start >= size) return "unsatisfiable" as const;
  return start <= end ? { start, end } : null;
}

/**
 * Sends a file from disk without loading it into memory. Supports Range requests
 * (audio and video seeking; Safari won't play media without them) and answers
 * 304 when the browser already has the current copy.
 */
export function fileResponse(
  request: Request,
  filename: string,
  stat: Stats,
  options: { contentType: string; cacheControl: string; download?: boolean }
): Response {
  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const headers = new Headers({
    "Content-Type": options.contentType,
    "Cache-Control": options.cacheControl,
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
    ETag: etag,
    "Last-Modified": stat.mtime.toUTCString(),
  });
  if (options.download) headers.set("Content-Disposition", "attachment");

  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }

  // If-Range names the copy the browser holds part of; if it changed, send it all.
  const ifRange = request.headers.get("if-range");
  const range =
    !ifRange || ifRange === headers.get("Last-Modified")
      ? parseRange(request.headers.get("range"), stat.size)
      : null;
  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${stat.size}`);
    return new Response(null, { status: 416, headers });
  }

  if (range) {
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${stat.size}`);
  }
  headers.set(
    "Content-Length",
    String(range ? range.end - range.start + 1 : stat.size)
  );
  const stream = createReadStream(filename, range ?? undefined);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    status: range ? 206 : 200,
    headers,
  });
}
