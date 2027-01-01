/**
 * Search and link-preview data for the public pages, built on the server so crawlers get one
 * title, description and canonical per page in the first HTML response.
 */
import { fieldDefault, V2_FIELDS } from "@/components/home-v2/content";
import type { Course } from "@server/database/schema";
import { coursePriceAmount } from "@server/payments";
import { coursePriceAt } from "@shared/coursePrice";
import { siteShareImagePath, SHARE_IMAGE_SETTING } from "@shared/shareImage";
import { LEGAL_PAGES, LEGAL_PAGES_APPROVED } from "@/lib/legalPages";
import type { Metadata } from "next";
import { siteUrl } from "./siteUrl";

type Settings = Record<string, string | null> | null;

/** Public pages and the key of their "Search & sharing" fields on Admin → Website. */
const PAGES: Record<string, { id: string; crumb: string }> = {
  "/": { id: "home", crumb: "Home" },
  "/courses": { id: "courses", crumb: "Courses" },
  "/about": { id: "about", crumb: "About" },
  "/success-stories": { id: "stories", crumb: "Success Stories" },
  "/how-it-works": { id: "process", crumb: "How It Works" },
  "/contact": { id: "contact", crumb: "Contact" },
  "/enroll": { id: "enroll", crumb: "Enroll" },
};

/** A website text as saved, else its older setting, else the built-in default. */
function content(settings: Settings, key: string): string {
  const field = V2_FIELDS[key];
  const stored = settings?.[key];
  if (stored !== null && stored !== undefined) return stored;
  const legacy = field.legacyKey ? settings?.[field.legacyKey] : null;
  if (legacy) return legacy;
  const value = fieldDefault(field, settings);
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** Plain one-line text (no tags, collapsed spaces, ~200 characters). */
export function previewText(value: string | null | undefined) {
  const text = (value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 200 ? `${text.slice(0, 197).trimEnd()}…` : text;
}

const absolute = (path: string) => new URL(path, siteUrl()).toString();
const pageUrl = (path: string) => `${siteUrl()}${path === "/" ? "" : path}`;

export function pageMetadata(
  path: string,
  settings: Settings
): Metadata | null {
  const page = PAGES[path];
  // Drafts get no metadata, so the caller keeps them out of search results.
  const legal = LEGAL_PAGES_APPROVED
    ? LEGAL_PAGES.find(item => item.path === path)
    : undefined;
  if (!page && !legal) return null;
  const title = legal
    ? `${legal.title} | FluentLearner`
    : content(settings, `v2_${page.id}_seo_title`);
  const description = legal
    ? legal.description
    : content(settings, `v2_${page.id}_seo_description`);
  const url = pageUrl(path);
  const image = {
    url: absolute(siteShareImagePath(settings?.[SHARE_IMAGE_SETTING])),
    width: 1200,
    height: 630,
    alt: title,
  };
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "FluentLearner",
      locale: "en_US",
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

const organization = () => ({
  "@type": "EducationalOrganization",
  "@id": `${siteUrl()}/#organization`,
  name: "FluentLearner",
  url: siteUrl(),
});

function breadcrumbs(items: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...items].map(
      (item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: pageUrl(item.path),
      })
    ),
  };
}

function faqPage(faqs: { question?: string; answer?: string }[]) {
  const entries = faqs.filter(faq => faq.question && faq.answer);
  if (!entries.length) return null;
  return {
    "@type": "FAQPage",
    mainEntity: entries.map(faq => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };
}

/** The "How It Works" questions, with the same {tokens} the page fills in. */
function processFaqs(settings: Settings) {
  const tokens: Record<string, string> = {
    scorers: content(settings, "v2_stat_total_scorers"),
    founder: content(settings, "v2_founder_name"),
  };
  try {
    const items = JSON.parse(content(settings, "v2_faq_items")) as {
      question: string;
      answer: string;
    }[];
    return items.map(item => ({
      question: item.question,
      answer: item.answer?.replace(
        /\{(\w+)\}/g,
        (match, name: string) => tokens[name] ?? match
      ),
    }));
  } catch {
    return [];
  }
}

/** schema.org data for a public page or course. */
export function structuredData(
  path: string,
  settings: Settings,
  course: Course | null
) {
  const graph: (object | null)[] = [];
  if (course) {
    const coursePath = `/courses/${course.slug || course.id}`;
    const amount = coursePriceAmount(coursePriceAt(course, Date.now()).price);
    graph.push(
      {
        "@type": "Course",
        name: course.name,
        description:
          previewText(course.shortDescription) ||
          previewText(course.description) ||
          course.name,
        url: pageUrl(coursePath),
        image: course.imageUrl ? absolute(course.imageUrl) : undefined,
        provider: organization(),
        offers: amount
          ? {
              "@type": "Offer",
              price: amount,
              priceCurrency: "BDT",
              category: "Paid",
              url: pageUrl(coursePath),
            }
          : undefined,
        hasCourseInstance: { "@type": "CourseInstance", courseMode: "Online" },
      },
      breadcrumbs([
        { name: "Courses", path: "/courses" },
        { name: course.name, path: coursePath },
      ]),
      faqPage(course.courseFaq ?? [])
    );
  } else if (path === "/") {
    graph.push(
      {
        ...organization(),
        description: content(settings, "v2_home_seo_description"),
        logo: absolute("/logo.svg"),
        image: absolute(siteShareImagePath(settings?.[SHARE_IMAGE_SETTING])),
        telephone: content(settings, "v2_contact_phone"),
        email: content(settings, "v2_contact_email"),
        address: {
          "@type": "PostalAddress",
          streetAddress: content(settings, "v2_contact_address"),
          addressCountry: "BD",
        },
        areaServed: { "@type": "Country", name: "Bangladesh" },
        sameAs: ["facebook", "youtube", "instagram"]
          .map(name => content(settings, `v2_social_${name}`))
          .filter(link => link.startsWith("http")),
      },
      { "@type": "WebSite", name: "FluentLearner", url: siteUrl() }
    );
  } else if (PAGES[path]) {
    graph.push(breadcrumbs([{ name: PAGES[path].crumb, path }]));
    if (path === "/how-it-works") graph.push(faqPage(processFaqs(settings)));
  }
  const entries = graph.filter(Boolean);
  return entries.length
    ? // "<" is escaped so saved text can never close the script tag.
      JSON.stringify({
        "@context": "https://schema.org",
        "@graph": entries,
      }).replace(/</g, "\\u003c")
    : null;
}
