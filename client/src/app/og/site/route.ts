/** GET /og/site: the site's 1200 × 630 link-preview image, chosen in Admin → Settings → Branding. */
import { courseShareImage, siteShareImageUrl } from "@server/courseShare";
import { siteUrl } from "../../siteUrl";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const image = await courseShareImage(
    null,
    siteUrl(),
    await siteShareImageUrl()
  );
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(image.length),
      // Pages link here with ?v=<fingerprint of the chosen image>, so a new image gets a new URL.
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
