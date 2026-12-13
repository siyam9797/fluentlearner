import sharp from "sharp";

const imageFormats: Record<string, string> = {
  jpg: "jpeg",
  jpeg: "jpeg",
  png: "png",
  webp: "webp",
  avif: "heif",
  gif: "gif",
};

/** The longest side a stored picture keeps; enough for full-screen retina display. */
const MAX_LONG_SIDE = 2400;
/** Tall screenshots and wide maps keep at least this on their short side, so text stays readable. */
const MIN_SHORT_SIDE = 1200;

/** The smaller size to store a picture at, or null when it is small enough already. */
function targetSize(width = 0, height = 0) {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  if (!short) return null;
  const scale = Math.max(MAX_LONG_SIDE / long, MIN_SHORT_SIDE / short);
  if (scale >= 1) return null;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Shrinks oversized pictures and compresses them. Keeps the format (so file
 * names and links stay valid) and any animation; never stores a larger result.
 */
export async function optimizeUploadedImage(
  data: Buffer | Uint8Array | string,
  extension: string
): Promise<Buffer | Uint8Array | string> {
  const format = imageFormats[extension.toLowerCase()];
  if (!format || typeof data === "string") return data;

  const original = Buffer.from(data);
  if (original.length < 1024 || original.length > 25 * 1024 * 1024) return data;

  try {
    const animated = format === "gif" || format === "webp";
    const image = sharp(original, {
      animated,
      autoOrient: true,
      limitInputPixels: 40_000_000,
    });
    const metadata = await image.metadata();
    if (metadata.format !== format) return data;
    // Re-encoding high-bit-depth images could discard detail.
    if (
      metadata.depth === "ushort" ||
      metadata.depth === "float" ||
      (metadata.bitsPerSample ?? 8) > 8 ||
      metadata.gainMap ||
      (format === "heif" && metadata.compression !== "av1")
    )
      return data;

    image.keepIccProfile();
    // Animations keep their size. Orientations 5–8 are stored sideways.
    if ((metadata.pages ?? 1) === 1) {
      const turned = (metadata.orientation ?? 1) >= 5;
      const size = targetSize(
        turned ? metadata.height : metadata.width,
        turned ? metadata.width : metadata.height
      );
      if (size) image.resize(size);
    }
    let optimized: Buffer;
    switch (format) {
      case "jpeg":
        optimized = await image
          .jpeg({ quality: 82, mozjpeg: true, progressive: true })
          .toBuffer();
        break;
      case "png":
        optimized = await image
          .png({ compressionLevel: 9, adaptiveFiltering: true, palette: false })
          .toBuffer();
        break;
      case "webp":
        optimized = await image.webp({ quality: 85, effort: 5 }).toBuffer();
        break;
      case "heif":
        optimized = await image.avif({ quality: 65, effort: 4 }).toBuffer();
        break;
      case "gif":
        optimized = await image
          .gif({
            reuse: true,
            effort: 8,
            interFrameMaxError: 0,
            interPaletteMaxError: 0,
            keepDuplicateFrames: true,
          })
          .toBuffer();
        break;
      default:
        return data;
    }

    if (optimized.length >= original.length) return data;
    if (animated) {
      const result = await sharp(optimized, { animated: true }).metadata();
      if (
        result.pages !== metadata.pages ||
        result.loop !== metadata.loop ||
        JSON.stringify(result.delay) !== JSON.stringify(metadata.delay)
      )
        return data;
    }
    return optimized;
  } catch {
    // A decoder failure should not make an otherwise valid upload fail.
    return data;
  }
}
