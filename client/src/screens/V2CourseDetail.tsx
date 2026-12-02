/** v2 Course detail page — /courses/:slug (slug or numeric id) */
import { BookOpen, CalendarClock, Check, Clock, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useLocation } from "@/lib/router";
import { useV2Content } from "@/components/home-v2/useV2Content";
import { pricingAt, useNow } from "@/components/home-v2/pricing";
import HvOfferCountdown from "@/components/home-v2/HvOfferCountdown";
import HvLayout, { HvPageHeader } from "@/components/home-v2/HvLayout";
import HvAccordion from "@/components/home-v2/HvAccordion";
import HvCTA from "@/components/home-v2/HvCTA";
import { DecorSquare, HvButton, Reveal } from "@/components/home-v2/primitives";
import { CATEGORY_LABELS } from "@/components/home-v2/data";
import { V2 } from "@/components/home-v2/routes";
import { usePublicData } from "@/contexts/PublicDataContext";
import { optimizedSrc, responsiveImage } from "@/lib/image";

const LEVEL_LABELS: Record<string, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  all: "All levels",
};

function toEmbedUrl(url: string) {
  return url
    .replace("watch?v=", "embed/")
    .replace("youtu.be/", "youtube.com/embed/")
    .replace(/&.*$/, "");
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h2 className="mb-6 flex items-center gap-3 text-[26px] lg:text-[30px]">
      <DecorSquare />
      {children}
    </h2>
  );
}

function CheckList({ items }: { items: string[] }) {
  return (
    <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {items.map(item => (
        <li key={item} className="flex items-start gap-3">
          <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-ink text-white">
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
          </span>
          <span className="text-lg">{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function V2CourseDetail() {
  const [pathname] = useLocation();
  const { courseDetail: initialCourse } = usePublicData();
  const ss = useV2Content();
  const { t } = ss;
  const slug = decodeURIComponent(pathname.split("/").filter(Boolean)[1] ?? "");
  const isId = /^\d+$/.test(slug);

  const bySlug = trpc.courses.getBySlug.useQuery(
    { slug },
    { enabled: !isId && !!slug }
  );
  const byId = trpc.courses.getById.useQuery(
    { id: Number(slug) },
    { enabled: isId }
  );
  const query = isId ? byId : bySlug;
  const prefetchedCourse =
    initialCourse &&
    (isId ? initialCourse.id === Number(slug) : initialCourse.slug === slug)
      ? initialCourse
      : null;
  const course = query.isSuccess ? query.data : prefetchedCourse;
  const now = useNow([course?.offerEndsAt]);

  if (!course && (query.isPending || query.isFetching)) {
    return (
      <HvLayout>
        <div
          className="flex min-h-[70vh] items-center justify-center pt-24"
          role="status"
        >
          <span className="h-10 w-10 animate-spin rounded-full border-2 border-ink border-t-transparent" />
          <span className="sr-only">Loading course</span>
        </div>
      </HvLayout>
    );
  }

  if (!course) {
    return (
      <HvLayout>
        <HvPageHeader
          crumbs={[
            { label: "Courses", href: V2.courses },
            { label: "Not found" },
          ]}
          title={t("v2_course_missing_title")}
          description={t("v2_course_missing_text")}
        >
          <HvButton href={V2.courses} variant="dark">
            {t("v2_course_missing_button")}
          </HvButton>
        </HvPageHeader>
        <div className="pb-24" />
      </HvLayout>
    );
  }

  const title = course.name;
  const features = course.features ?? [];
  const outcomes = course.learningOutcomes ?? [];
  const curriculum = course.curriculum ?? [];
  const faqs = course.courseFaq ?? [];
  const seatsLeft = course.maxStudents
    ? Math.max(0, course.maxStudents - (course.enrolledCount ?? 0))
    : null;
  const whatsappHref = `https://wa.me/${ss.whatsappNumber}?text=${encodeURIComponent(
    course.enrollMessage ||
      `I would like to learn more about the "${title}" course.`
  )}`;

  const facts = [
    {
      icon: BookOpen,
      label: "Level",
      value: LEVEL_LABELS[course.level] ?? null,
    },
    { icon: Clock, label: "Duration", value: course.duration },
    { icon: CalendarClock, label: "Schedule", value: course.schedule },
    {
      icon: Users,
      label: "Batch size",
      value: course.maxStudents ? `Up to ${course.maxStudents} students` : null,
    },
  ].filter(fact => fact.value);

  return (
    <HvLayout>
      {/* Title and share tags (featured image preview) come from generateMetadata in app/[[...path]]/page.tsx. */}
      <HvPageHeader
        crumbs={[{ label: "Courses", href: V2.courses }, { label: title }]}
        title={title}
        description={
          course.nameEn && course.nameEn !== title
            ? [course.nameEn, course.shortDescription]
                .filter(Boolean)
                .join(" — ")
            : course.shortDescription
        }
      >
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-brand-red px-4 py-1.5 text-sm font-medium text-white">
            {CATEGORY_LABELS[course.category] ?? "Course"}
          </span>
          {course.badge && (
            <span className="rounded-full border border-ink/20 px-4 py-1.5 text-sm font-medium">
              {course.badge}
            </span>
          )}
        </div>
      </HvPageHeader>

      <section className="pb-20 pt-12 lg:pb-32 lg:pt-16">
        <div className="mx-auto grid max-w-[1262px] gap-12 px-5 sm:px-8 lg:grid-cols-[1fr_380px] lg:gap-16">
          <div className="flex min-w-0 flex-col gap-14 lg:gap-16">
            {course.imageUrl && (
              <img
                {...responsiveImage(
                  course.imageUrl,
                  "(min-width: 1262px) 800px, 100vw",
                  1200
                )}
                alt={`${title} course`}
                className="aspect-[4/3] w-full rounded-[var(--radius-card)] object-cover"
              />
            )}

            {facts.length > 0 && (
              <dl className="flex flex-wrap gap-px overflow-hidden rounded-[var(--radius-card)] bg-ink/15">
                {facts.map(fact => (
                  <div
                    key={fact.label}
                    className="flex flex-1 basis-[calc(50%-1px)] flex-col gap-2 bg-sand p-5 md:basis-0"
                  >
                    <dt className="flex items-center gap-2 text-sm text-ink/70">
                      <fact.icon className="h-4 w-4" aria-hidden="true" />
                      {fact.label}
                    </dt>
                    <dd className="font-medium">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            {(course.fullDescription || course.description) && (
              <Reveal>
                <SectionTitle>{t("v2_course_about_title")}</SectionTitle>
                <div className="whitespace-pre-line text-lg leading-relaxed text-ink/80">
                  {course.fullDescription || course.description}
                </div>
              </Reveal>
            )}

            {outcomes.length > 0 && (
              <Reveal>
                <SectionTitle>{t("v2_course_outcomes_title")}</SectionTitle>
                <CheckList items={outcomes} />
              </Reveal>
            )}

            {course.videoUrl && (
              <Reveal>
                <SectionTitle>{t("v2_course_video_title")}</SectionTitle>
                <div className="aspect-video overflow-hidden rounded-[var(--radius-card)] bg-ink">
                  <iframe
                    src={toEmbedUrl(course.videoUrl)}
                    title={`${title} introduction video`}
                    className="h-full w-full"
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </Reveal>
            )}

            {curriculum.length > 0 && (
              <Reveal>
                <SectionTitle>{t("v2_course_curriculum_title")}</SectionTitle>
                <HvAccordion
                  numbered
                  items={curriculum.map(module => ({
                    title: module.title,
                    body: (
                      <p className="whitespace-pre-line">{module.content}</p>
                    ),
                  }))}
                />
              </Reveal>
            )}

            {course.targetAudience && (
              <Reveal>
                <SectionTitle>{t("v2_course_audience_title")}</SectionTitle>
                <p className="whitespace-pre-line text-lg leading-relaxed text-ink/80">
                  {course.targetAudience}
                </p>
              </Reveal>
            )}

            {course.instructorName && (
              <Reveal className="flex flex-col gap-6 rounded-[var(--radius-card)] bg-ink p-6 text-cream sm:flex-row sm:items-center lg:p-8">
                {course.instructorPhoto && (
                  <img
                    src={optimizedSrc(course.instructorPhoto, 256)}
                    width={96}
                    height={96}
                    loading="lazy"
                    alt={course.instructorName}
                    className="h-24 w-24 flex-none rounded-full object-cover"
                  />
                )}
                <div>
                  <p className="text-sm uppercase tracking-[0.14em] text-ash">
                    {t("v2_course_mentor_label")}
                  </p>
                  <h2 className="mt-1 text-2xl text-cream">
                    {course.instructorName}
                  </h2>
                  {course.instructorBio && (
                    <p className="mt-3 whitespace-pre-line text-ash">
                      {course.instructorBio}
                    </p>
                  )}
                </div>
              </Reveal>
            )}

            {faqs.length > 0 && (
              <Reveal>
                <SectionTitle>{t("v2_course_faq_title")}</SectionTitle>
                <HvAccordion
                  defaultOpen={null}
                  items={faqs.map(faq => ({
                    title: faq.question,
                    body: <p className="whitespace-pre-line">{faq.answer}</p>,
                  }))}
                />
              </Reveal>
            )}
          </div>

          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-[var(--radius-card)] bg-brand-red p-6 text-white lg:p-8">
              <p className="text-sm text-white">{t("v2_course_fee_label")}</p>
              <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-[44px] font-semibold leading-none">
                  {pricingAt(course, now).price || t("v2_course_no_price")}
                </span>
                {pricingAt(course, now).originalPrice && (
                  <span className="text-lg text-white/90 line-through">
                    {pricingAt(course, now).originalPrice}
                  </span>
                )}
              </div>
              <HvOfferCountdown
                endsAt={course.offerEndsAt}
                label={t("v2_course_offer_label")}
              />
              {seatsLeft !== null && seatsLeft > 0 && (
                <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm">
                  <span
                    className="h-2 w-2 animate-pulse rounded-full bg-white"
                    aria-hidden="true"
                  />
                  {seatsLeft} seats left
                </p>
              )}

              <div className="mt-8 flex flex-col gap-3">
                <HvButton
                  href={V2.enroll(course.id)}
                  variant="inverse"
                  className="w-full"
                >
                  {t("v2_course_enroll_text")}
                </HvButton>
                <HvButton
                  href={whatsappHref}
                  variant="light"
                  external
                  className="w-full"
                >
                  {t("v2_course_whatsapp_text")}
                </HvButton>
              </div>

              {features.length > 0 && (
                <ul className="mt-8 flex flex-col gap-3 border-t border-white/20 pt-6">
                  {features.map(feature => (
                    <li
                      key={feature}
                      className="flex items-start gap-3 text-white/90"
                    >
                      <Check
                        className="mt-0.5 h-4 w-4 flex-none"
                        strokeWidth={3}
                        aria-hidden="true"
                      />
                      {feature}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </section>

      {ss.on("v2_course_cta_show") && <HvCTA />}
    </HvLayout>
  );
}
