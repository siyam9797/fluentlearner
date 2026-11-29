/** Site setting (Admin → Settings → Branding) holding the link-preview image. */
export const SHARE_IMAGE_SETTING = "share_image";

/** Short fingerprint of an image URL, so preview caches refetch when the image changes. */
export function shareImageVersion(imageUrl: string | null | undefined) {
  let hash = 5381;
  for (const char of imageUrl?.trim() ?? "")
    hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}

/** Path of the site's 1200 × 630 share image. */
export function siteShareImagePath(imageUrl: string | null | undefined) {
  return `/og/site?v=${shareImageVersion(imageUrl)}`;
}
