import fs from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { ENV } from "./_core/env";
import { cleanFileName } from "./storage";
import { getDb } from "./db";
import { privateFolder } from "./privateFolders";
import {
  appUsers,
  courses,
  enrollments,
  learningResources,
  mockAnswers,
  mockQuestions,
  mockSections,
  paymentSettings,
  siteSettings,
  successStories,
} from "./database/schema";

export type MediaKind = "image" | "video" | "audio" | "document";

export type MediaFile = {
  key: string;
  url: string;
  name: string;
  size: number;
  modifiedAt: string;
  kind: MediaKind;
  inUse: boolean;
};

const imageExtensions = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "svg",
  "avif",
]);
const videoExtensions = new Set(["mp4", "webm", "mov", "m4v"]);
const audioExtensions = new Set(["mp3", "wav", "m4a", "aac", "ogg", "webm"]);

function kindFromName(name: string): MediaKind {
  const extension = name.split(".").pop()?.toLowerCase() || "";
  if (imageExtensions.has(extension)) return "image";
  if (videoExtensions.has(extension)) return "video";
  if (audioExtensions.has(extension)) return "audio";
  return "document";
}

function publicUrl(key: string) {
  return `${ENV.publicUploadUrl.replace(/\/$/, "")}/${key.split(path.sep).join("/")}`;
}

function safeMediaKey(value: string) {
  const prefix = ENV.publicUploadUrl.replace(/\/$/, "");
  const withoutPrefix = value.startsWith(`${prefix}/`)
    ? value.slice(prefix.length + 1)
    : value;
  const key = withoutPrefix
    .replace(/^\/+/, "")
    .split(/[\\/]+/)
    .filter(part => part && part !== "." && part !== "..")
    .join("/");
  if (!key || key !== withoutPrefix.replace(/^\/+/, "").replace(/\\/g, "/"))
    throw new Error("Invalid media path");
  return key;
}

async function collectFiles(
  directory: string,
  root: string
): Promise<Omit<MediaFile, "inUse">[]> {
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const results = await Promise.all(
    entries.map(async entry => {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) return collectFiles(target, root);
      if (!entry.isFile()) return [];
      const info = await fs.stat(target);
      const key = path.relative(root, target).split(path.sep).join("/");
      return [
        {
          key,
          url: publicUrl(key),
          name: entry.name,
          size: info.size,
          modifiedAt: info.mtime.toISOString(),
          kind: kindFromName(entry.name),
        },
      ];
    })
  );
  return results.flat();
}

/** The bundled logos and favicon (client/public), copied into the library under branding/. */
const BRANDING_FILES = ["logo.svg", "logo-white.svg", "favicon.jpg"];

/** Puts the default logos and favicon in the media library so they can be picked like any upload. */
async function ensureBrandingFiles() {
  const folder = path.join(path.resolve(ENV.uploadDir), "branding");
  await fs.mkdir(folder, { recursive: true });
  await Promise.all(
    BRANDING_FILES.map(async name => {
      const target = path.join(folder, name);
      if (await fs.stat(target).catch(() => null)) return;
      await fs
        .copyFile(path.resolve("client/public", name), target)
        .catch(error =>
          console.warn(`[Media] Could not add ${name} to the library:`, error)
        );
    })
  );
}

async function usedMediaUrls() {
  const db = await getDb();
  const used = new Set<string>();
  if (!db) return used;
  const add = (value: unknown) => {
    if (typeof value === "string" && value.trim()) used.add(value.trim());
  };
  const rows = await Promise.all([
    db
      .select({
        imageUrl: courses.imageUrl,
        instructorPhoto: courses.instructorPhoto,
        videoUrl: courses.videoUrl,
      })
      .from(courses),
    db
      .select({
        imageUrl: successStories.imageUrl,
        thumbnailUrl: successStories.thumbnailUrl,
      })
      .from(successStories),
    db
      .select({
        iconUrl: paymentSettings.iconUrl,
        qrCodeUrl: paymentSettings.qrCodeUrl,
      })
      .from(paymentSettings),
    db
      .select({ paymentScreenshotUrl: enrollments.paymentScreenshotUrl })
      .from(enrollments),
    db.select({ settingValue: siteSettings.settingValue }).from(siteSettings),
    db.select({ fileUrl: learningResources.fileUrl }).from(learningResources),
    db.select({ avatarUrl: appUsers.avatarUrl }).from(appUsers),
    db
      .select({
        imageUrl: mockSections.imageUrl,
        audioUrl: mockSections.audioUrl,
      })
      .from(mockSections),
    db.select({ audioUrl: mockAnswers.audioUrl }).from(mockAnswers),
    db.select({ audioUrl: mockQuestions.audioUrl }).from(mockQuestions),
  ]);
  rows.flat().forEach(row => Object.values(row).forEach(add));
  // Pictures placed inside passages, tasks and questions count as in use too.
  const richText = await db
    .select({
      content: mockSections.content,
      questionLayout: mockSections.questionLayout,
    })
    .from(mockSections);
  const questionText = await db
    .select({
      instruction: mockQuestions.instruction,
      prompt: mockQuestions.prompt,
    })
    .from(mockQuestions);
  const prefix = ENV.publicUploadUrl.replace(/\/$/, "");
  [
    ...richText.flatMap(row => [row.content, row.questionLayout]),
    ...questionText.flatMap(row => [row.instruction, row.prompt]),
  ].forEach(text => {
    // The quote is escaped (\") inside a question layout's JSON.
    for (const [, src] of (text ?? "").matchAll(/src=\\?"([^"\\]+)/g))
      if (src?.startsWith(`${prefix}/`)) add(src);
  });
  // The default branding files back the site's logos and favicon; keep them from being deleted.
  BRANDING_FILES.forEach(name =>
    used.add(publicUrl(path.join("branding", name)))
  );
  return used;
}

export async function listMediaFiles(): Promise<MediaFile[]> {
  const root = path.resolve(ENV.uploadDir);
  await ensureBrandingFiles();
  const [files, used] = await Promise.all([
    collectFiles(root, root),
    usedMediaUrls(),
  ]);
  return files
    .map(file => ({ ...file, inUse: used.has(file.url) }))
    .sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt));
}

export async function deleteMediaFile(value: string) {
  const key = safeMediaKey(value);
  const url = publicUrl(key);
  const used = await usedMediaUrls();
  if (used.has(url))
    throw new Error("This file is in use and cannot be deleted.");
  const root = path.resolve(ENV.uploadDir);
  const target = path.resolve(root, key);
  if (!target.startsWith(`${root}${path.sep}`))
    throw new Error("Invalid media path");
  try {
    await fs.unlink(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

/** Columns that hold exactly one file's address. */
const URL_COLUMNS = [
  courses.imageUrl,
  courses.instructorPhoto,
  courses.videoUrl,
  successStories.imageUrl,
  successStories.thumbnailUrl,
  paymentSettings.iconUrl,
  paymentSettings.qrCodeUrl,
  enrollments.paymentScreenshotUrl,
  learningResources.fileUrl,
  appUsers.avatarUrl,
  siteSettings.settingValue,
  mockSections.imageUrl,
  mockSections.audioUrl,
  mockAnswers.audioUrl,
  mockQuestions.audioUrl,
];

/** Rich text that holds pictures: passages, tasks, question layouts, instructions and prompts. */
const RICH_TEXT_COLUMNS = [
  mockSections.content,
  mockSections.questionLayout,
  mockQuestions.instruction,
  mockQuestions.prompt,
];

/**
 * Renames a file in its own folder and points everything that used it at the new name.
 * The extension stays, and an existing file is never overwritten.
 */
export async function renameMediaFile(value: string, requestedName: string) {
  const key = safeMediaKey(value);
  // A recording's name says which student made it (server/uploadAccess.ts).
  if (privateFolder(key.split("/")[0]) === "speaking")
    throw new Error("Speaking recordings cannot be renamed.");
  const folder = path.posix.dirname(key);
  const oldName = path.posix.basename(key);
  const oldExtension = path.posix.extname(oldName).slice(1);
  const typed = requestedName
    .trim()
    .replace(new RegExp(`\\.${oldExtension}$`, "i"), "");
  if (!typed.replace(/[^a-zA-Z0-9]/g, ""))
    throw new Error("Enter a file name.");
  const { base } = cleanFileName(`${typed}.${oldExtension}`, oldExtension);
  const newName = `${base}.${oldExtension.toLowerCase()}`;
  if (newName === oldName) return { key, url: publicUrl(key), name: oldName };

  const newKey = folder === "." ? newName : `${folder}/${newName}`;
  const root = path.resolve(ENV.uploadDir);
  const from = path.resolve(root, key);
  const to = path.resolve(root, newKey);
  if (
    !from.startsWith(`${root}${path.sep}`) ||
    !to.startsWith(`${root}${path.sep}`)
  )
    throw new Error("Invalid media path");
  if (await fs.stat(to).catch(() => null))
    throw new Error(`A file named “${newName}” already exists.`);
  await fs.stat(from).catch(() => {
    throw new Error("That file no longer exists.");
  });

  const oldUrl = publicUrl(key);
  const newUrl = publicUrl(newKey);
  const db = await getDb();
  const moveFile = async () => {
    // A hard link fails if the name is taken, so a file can never be overwritten.
    await fs.link(from, to);
    await fs.unlink(from);
  };
  if (!db) {
    await moveFile();
    return { key: newKey, url: newUrl, name: newName };
  }
  await db.transaction(async tx => {
    for (const column of URL_COLUMNS)
      await tx
        .update(column.table)
        .set({ [column.name]: newUrl })
        .where(eq(column, oldUrl));
    for (const column of RICH_TEXT_COLUMNS)
      // The address is followed by a closing quote (escaped inside a question layout's JSON).
      for (const ending of ['"', '\\"'])
        await tx
          .update(column.table)
          .set({
            [column.name]: sql`REPLACE(${column}, ${oldUrl + ending}, ${newUrl + ending})`,
          })
          .where(sql`INSTR(${column}, ${oldUrl + ending}) > 0`);
    await moveFile();
  });
  return { key: newKey, url: newUrl, name: newName };
}
