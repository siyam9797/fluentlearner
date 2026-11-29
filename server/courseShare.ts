/**
 * Link previews for the site and its course pages (WhatsApp, Facebook, Messenger, LinkedIn, X…).
 *
 * Preview crawlers read the page's HTML once and fetch og:image themselves. Course featured images
 * are uploaded at full size (often 2000px+, several hundred KB), which WhatsApp in particular skips
 * (it drops images above roughly 300 KB). So every course gets a dedicated 1200 × 630 JPEG made from
 * its featured image, served at /og/course/<slug or id>. Other pages (and courses without a featured
 * image) use the share image chosen in Admin → Settings → Branding, served at /og/site.
 *
 * Only images stored on this site (uploads or public/) are read; other URLs fall back to the default
 * share image, so the server never fetches arbitrary addresses.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { SHARE_IMAGE_SETTING, shareImageVersion } from "../shared/shareImage";
import { ENV } from "./_core/env";
import { getActiveCourses, getSiteSettingByKey } from "./db";
import type { Course } from "./database/schema";

export const SHARE_IMAGE = { width: 1200, height: 630 } as const;
/** Stay under WhatsApp's preview size limit with room to spare. */
const MAX_BYTES = 280 * 1024;
// The standalone production server runs from its own folder, with public/ right beside it.
const PUBLIC_DIR = path.resolve(
  existsSync("client/public") ? "client/public" : "public"
);
const DEFAULT_IMAGE = path.join(PUBLIC_DIR, "og-default.jpg");

/** An active course by slug, or by numeric ID, as the course page looks it up. */
export async function findActiveCourse(key: string) {
  const rows = await getActiveCourses();
  return (
    rows.find(course =>
      /^\d+$/.test(key) ? course.id === Number(key) : course.slug === key
    ) ?? null
  );
}

/** The share image saved in Admin → Settings → Branding, if any. */
export async function siteShareImageUrl() {
  const setting = await getSiteSettingByKey(SHARE_IMAGE_SETTING).catch(
    () => undefined
  );
  return setting?.settingValue?.trim() || null;
}

/** Path of the course's share image, versioned so a new featured image busts preview caches. */
export function courseShareImagePath(
  course: Pick<Course, "id" | "slug" | "updatedAt" | "imageUrl">,
  siteImageUrl: string | null = null
) {
  const updated = new Date(course.updatedAt).getTime() || 0;
  // A course without its own image shows the site's, so a new site image must change the URL too.
  const version = course.imageUrl?.trim()
    ? updated
    : `${updated}-${shareImageVersion(siteImageUrl)}`;
  return `/og/course/${encodeURIComponent(course.slug || String(course.id))}?v=${version}`;
}

/** Resolve `child` inside `root`, refusing anything that escapes it. */
async function fileInside(root: string, child: string) {
  const parts = child.split("/").filter(Boolean);
  if (parts.some(part => part === "." || part === ".." || part.includes("\\")))
    return null;
  const target = path.resolve(root, ...parts);
  try {
    const [realRoot, realTarget] = await Promise.all([
      fs.realpath(root),
      fs.realpath(target),
    ]);
    if (!realTarget.startsWith(`${realRoot}${path.sep}`)) return null;
    return (await fs.stat(realTarget)).isFile() ? realTarget : null;
  } catch {
    return null;
  }
}

/** The local file behind a stored image URL ("/uploads/…", "https://<this site>/uploads/…", "/logo.png"). */
export async function localImageFile(
  imageUrl: string | null | undefined,
  siteOrigin: string
) {
  if (!imageUrl?.trim()) return null;
  let url: URL;
  try {
    url = new URL(imageUrl.trim(), siteOrigin);
  } catch {
    return null;
  }
  if (url.origin !== new URL(siteOrigin).origin) return null;
  const pathname = decodeURIComponent(url.pathname);
  // PUBLIC_UPLOAD_URL may be a path ("/uploads") or a full URL; match on the path.
  const uploadPath = new URL(ENV.publicUploadUrl, siteOrigin).pathname;
  const uploadPrefix = `${uploadPath.replace(/\/+$/, "")}/`;
  if (pathname.startsWith(uploadPrefix))
    return fileInside(
      path.resolve(ENV.uploadDir),
      pathname.slice(uploadPrefix.length)
    );
  return fileInside(PUBLIC_DIR, pathname);
}

async function render(source: Buffer) {
  const base = sharp(source, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(SHARE_IMAGE.width, SHARE_IMAGE.height, {
      fit: "cover",
      position: "attention",
    })
    .flatten({ background: "#ffffff" });
  let output = await base
    .clone()
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  for (const quality of [70, 58]) {
    if (output.length <= MAX_BYTES) break;
    output = await base.clone().jpeg({ quality, mozjpeg: true }).toBuffer();
  }
  return output;
}

// Re-encoding is cheap but not free; crawlers fetch the same image repeatedly.
const cache = new Map<string, Buffer>();

/** The first of these stored images that can be read and resized, else the built-in default. */
async function firstShareImage(
  imageUrls: (string | null | undefined)[],
  siteOrigin: string
) {
  for (const imageUrl of imageUrls) {
    const file = await localImageFile(imageUrl, siteOrigin);
    if (!file) continue;
    try {
      return await render(await fs.readFile(file));
    } catch {
      // Not a readable image; try the next one.
    }
  }
  return render(await fs.readFile(DEFAULT_IMAGE));
}

/**
 * The 1200 × 630 share JPEG for a course, or for the site when there is no course. Order:
 * course featured image, share image from settings, built-in default.
 */
export async function courseShareImage(
  course: Course | null,
  siteOrigin: string,
  siteImageUrl: string | null = null
) {
  const key = JSON.stringify([
    course?.id,
    course && new Date(course.updatedAt).getTime(),
    course?.imageUrl,
    siteImageUrl,
  ]);
  const hit = cache.get(key);
  if (hit) return hit;

  const image = await firstShareImage(
    [course?.imageUrl, siteImageUrl],
    siteOrigin
  );
  if (cache.size > 200) cache.clear();
  cache.set(key, image);
  return image;
}
