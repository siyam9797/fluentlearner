import ClientApp from "@/ClientApp";
import {
  CATEGORY_LABELS,
  type CourseCard,
  type StoryCard,
} from "@/components/home-v2/data";
import {
  getActiveCourses,
  getActiveSuccessStories,
  getFeaturedSuccessStories,
} from "@server/db";
import { getPublicSiteSettings } from "@server/publicSiteSettings";
import { getPublicMetaConfig } from "@server/metaSettings";
import { META_DATASET_ID } from "@shared/meta";
import type { Metadata } from "next";
import {
  courseShareImagePath,
  findActiveCourse,
  SHARE_IMAGE,
  siteShareImageUrl,
} from "@server/courseShare";
import { siteUrl } from "../siteUrl";
import { pageMetadata, previewText, structuredData } from "../seo";

/**
 * Titles and share tags are set here, on the server, because search engines and link-preview
 * crawlers read the first HTML response. Course previews use the course's featured image resized
 * for sharing (/og/course/…). Anything that isn't a public page is kept out of search results.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}): Promise<Metadata> {
  const path = (await params).path ?? [];
  const hidden: Metadata = { robots: { index: false, follow: false } };
  if (path[0] !== "courses" || path.length !== 2) {
    const settings = await getPublicSiteSettings().catch(() => null);
    return pageMetadata(`/${path.join("/")}`, settings) ?? hidden;
  }
  let course;
  try {
    course = await findActiveCourse(decodeURIComponent(path[1]));
  } catch {
    // The database is unreachable: don't tell search engines to drop the course.
    return {};
  }
  if (!course) return hidden;
  const base = siteUrl();
  const title = `${course.name} Course in Bangladesh | FluentLearner`;
  const description =
    previewText(course.shortDescription) ||
    previewText(course.description) ||
    `${course.name} — FluentLearner IELTS coaching`;
  const url = `${base}/courses/${course.slug || course.id}`;
  const image = {
    url: `${base}${courseShareImagePath(course, await siteShareImageUrl())}`,
    width: SHARE_IMAGE.width,
    height: SHARE_IMAGE.height,
    type: "image/jpeg",
    alt: course.name,
  };
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      siteName: "FluentLearner",
      url,
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  const path = (await params).path ?? [];
  const firstSegment = path[0];
  const publicPage = firstSegment !== "admin" && firstSegment !== "student";
  const metaConfig = publicPage
    ? await getPublicMetaConfig().catch(() => ({
        enabled: false,
        capiEnabled: false,
        datasetId: META_DATASET_ID,
      }))
    : { enabled: false, capiEnabled: false, datasetId: META_DATASET_ID };
  const [rows, settings, storyRows, featuredRows] = publicPage
    ? await Promise.all([
        getActiveCourses().catch(() => null),
        getPublicSiteSettings().catch(() => null),
        getActiveSuccessStories().catch(() => null),
        getFeaturedSuccessStories().catch(() => null),
      ])
    : [null, null, null, null];
  const courses: CourseCard[] | null =
    rows?.map(course => ({
      id: course.id,
      slug: course.slug,
      title: course.name,
      subtitle:
        course.nameEn && course.nameEn !== course.name ? course.nameEn : null,
      description: course.shortDescription,
      label: CATEGORY_LABELS[course.category] ?? "Course",
      category: course.category,
      price: course.price,
      regularPrice: course.regularPrice,
      originalPrice: course.originalPrice,
      offerEndsAt: course.offerEndsAt,
      duration: course.duration,
      imageUrl: course.imageUrl,
    })) ?? null;
  const courseKey = path[0] === "courses" && path.length === 2 ? path[1] : null;
  const courseDetail =
    courseKey && rows
      ? (rows.find(course =>
          /^\d+$/.test(courseKey)
            ? course.id === Number(courseKey)
            : course.slug === courseKey
        ) ?? null)
      : null;
  const allStories: StoryCard[] | null =
    storyRows?.map(story => ({
      id: story.id,
      name: story.studentName,
      band: story.bandScore,
      detail: story.courseName,
      imageUrl: story.imageUrl,
      quote: story.testimonial,
      category: story.category,
      date: story.achievementDate,
    })) ?? null;
  const featuredStories: StoryCard[] | null =
    featuredRows?.map(story => ({
      id: story.id,
      name: story.studentName,
      band: story.bandScore,
      detail: story.courseName,
      imageUrl: story.thumbnailUrl || story.imageUrl,
      quote: story.testimonial,
    })) ?? null;

  const jsonLd =
    publicPage && (!courseKey || courseDetail)
      ? structuredData(`/${path.join("/")}`, settings, courseDetail)
      : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
      )}
      <ClientApp
        courses={courses}
        courseDetail={courseDetail}
        featuredStories={featuredStories}
        allStories={allStories}
        settings={settings}
        metaConfig={metaConfig}
      />
    </>
  );
}
