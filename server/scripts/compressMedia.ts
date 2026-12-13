/**
 * Compress the files already in the upload folder. New uploads are compressed
 * automatically; this is for the ones stored before that.
 *
 *   npx tsx server/scripts/compressMedia.ts [folder]
 *       [--apply]   rewrite the files (the default only reports the savings)
 *       [--audio]   also re-encode MP3s above 112 kbps to 96 kbps (needs ffmpeg)
 *
 * The folder defaults to UPLOAD_DIR. File names stay the same, so no links break.
 * Originals are copied to ./media-backup/<time>/ before being replaced.
 */
import "dotenv/config";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { ENV } from "../_core/env";
import { optimizeUploadedImage } from "../imageOptimizer";

const run = promisify(execFile);
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const audio = args.includes("--audio");
const root = path.resolve(args.find(a => !a.startsWith("--")) ?? ENV.uploadDir);
const backup = path.resolve("media-backup", new Date().toISOString().replace(/[:.]/g, "-"));
/** Smaller savings aren't worth another generation of lossy compression. */
const MIN_SAVING = 0.15;

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

async function compressAudio(file: string, size: number) {
  const { stdout } = await run("ffprobe", [
    "-v", "error", "-show_entries", "format=bit_rate", "-of", "csv=p=0", file,
  ]);
  if (!(Number(stdout) > 112_000)) return null;
  const temp = path.join(os.tmpdir(), `compress-${process.pid}.mp3`);
  try {
    await run("ffmpeg", [
      "-v", "error", "-y", "-i", file, "-map", "0:a", "-codec:a", "libmp3lame", "-b:a", "96k", temp,
    ]);
    const result = await fs.readFile(temp);
    return result.length < size ? result : null;
  } finally {
    await fs.rm(temp, { force: true });
  }
}

async function main() {
  if (audio) {
    await run("ffmpeg", ["-version"]).catch(() => {
      throw new Error("--audio needs ffmpeg (apt install ffmpeg)");
    });
  }
  const entries = await fs.readdir(root, { recursive: true, withFileTypes: true });
  let before = 0;
  let after = 0;
  let count = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const extension = path.extname(file).slice(1).toLowerCase();
    const info = await fs.stat(file);
    let result: Buffer | null = null;
    if (/^(jpe?g|png|webp|avif|gif)$/.test(extension)) {
      result = Buffer.from(await optimizeUploadedImage(await fs.readFile(file), extension));
    } else if (audio && extension === "mp3") {
      result = await compressAudio(file, info.size);
    }
    if (!result || result.length > info.size * (1 - MIN_SAVING)) continue;

    const name = path.relative(root, file);
    console.log(`${name}: ${mb(info.size)} → ${mb(result.length)}`);
    before += info.size;
    after += result.length;
    count++;
    if (!apply) continue;

    const copy = path.join(backup, name);
    await fs.mkdir(path.dirname(copy), { recursive: true });
    await fs.copyFile(file, copy);
    // Write beside the file, then swap, so a visitor never gets half a file.
    const temp = `${file}.tmp`;
    await fs.writeFile(temp, result, { mode: info.mode });
    await fs.rename(temp, file);
  }
  console.log(`\n${count} files: ${mb(before)} → ${mb(after)}`);
  if (!apply) console.log("Dry run: nothing was changed. Add --apply to rewrite them.");
  else if (count) console.log(`Originals saved in ${backup}`);
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
