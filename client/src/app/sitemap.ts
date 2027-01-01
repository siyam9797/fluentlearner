import type { MetadataRoute } from "next";
import { getActiveCourses } from "@server/db";
import { LEGAL_PAGES, LEGAL_PAGES_APPROVED } from "@/lib/legalPages";
import { siteUrl } from "./siteUrl";

export const revalidate = 3600;

const PAGES = [
  "/",
  "/courses",
  "/about",
  "/success-stories",
  "/how-it-works",
  "/contact",
  "/enroll",
  ...(LEGAL_PAGES_APPROVED ? LEGAL_PAGES.map(page => page.path) : []),
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const courses = (await getActiveCourses().catch(() => null)) ?? [];
  return [
    ...PAGES.map(path => ({ url: `${base}${path === "/" ? "" : path}` })),
    ...courses.map(course => ({
      url: `${base}/courses/${course.slug || course.id}`,
      lastModified: course.updatedAt,
    })),
  ];
}
