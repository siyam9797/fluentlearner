import { useState } from "react";
import { BookOpen, Clock } from "lucide-react";
import { Link } from "@/lib/router";
import { ArrowButton, DecorSquare, HvButton, Reveal } from "./primitives";
import { useCourseCards } from "./hooks";
import { V2 } from "./routes";
import { useV2Content } from "./useV2Content";
import { pricingAt, useNow } from "./pricing";
import HvOfferCountdown from "./HvOfferCountdown";
import type { CourseCard } from "./data";
import { responsiveImage } from "@/lib/image";

export function CourseItem({
  course,
  index,
  heading: Heading = "h3",
  priority = false,
}: {
  course: CourseCard;
  index: number;
  /** h2 where the cards sit directly under the page title, h3 under a section title. */
  heading?: "h2" | "h3";
  /** Load the image straight away (cards on screen at page load). */
  priority?: boolean;
}) {
  const { t } = useV2Content();
  const href = course.id > 0 ? V2.course(course.slug || course.id) : V2.courses;
  const [imageFailed, setImageFailed] = useState(false);
  const now = useNow([course.offerEndsAt]);
  const shown = pricingAt(course, now);
  return (
    <Link
      href={href}
      className="group flex h-full flex-col justify-between rounded-[var(--radius-card)] bg-sand p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <span className="flex items-center gap-2 text-base">
          <DecorSquare />
          {course.label}
        </span>
        <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-[var(--radius-control)] sm:w-[190px] lg:w-[250px]">
          {course.imageUrl && !imageFailed ? (
            <img
              {...responsiveImage(
                course.imageUrl,
                "(min-width: 1024px) 250px, (min-width: 640px) 190px, 100vw",
                828
              )}
              alt={`${course.title} course`}
              loading={priority ? undefined : "lazy"}
              fetchPriority={priority ? "high" : undefined}
              onError={() => setImageFailed(true)}
              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
          ) : (
            <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-ink p-4 text-cream">
              <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-ash">
                FluentLearner
              </span>
              <span className="text-[44px] font-semibold leading-none">
                {String(index + 1).padStart(2, "0")}
              </span>
              <BookOpen
                className="absolute -bottom-3 right-3 h-20 w-20 text-white/[0.07] transition-transform duration-700 group-hover:-translate-y-1 group-hover:scale-105"
                strokeWidth={1.25}
                aria-hidden="true"
              />
              <span
                className="absolute right-4 top-4 h-2.5 w-2.5 rounded-[2px] bg-brand-red"
                aria-hidden="true"
              />
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-4 sm:mt-10 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
        <div className="flex flex-col gap-2">
          <Heading className="text-2xl lg:text-[28px] transition-colors group-hover:text-brand-red">
            {course.title}
          </Heading>
          {course.subtitle && <p className="text-ink/70">{course.subtitle}</p>}
          {course.description && (
            <p className="line-clamp-2">{course.description}</p>
          )}
          <HvOfferCountdown
            endsAt={course.offerEndsAt}
            label={t("v2_course_offer_label")}
            compact
          />
          {(shown.price || course.duration) && (
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink/70">
              {shown.price && (
                <span className="inline-flex items-baseline gap-2">
                  <span className="text-base font-semibold text-ink">
                    {shown.price}
                  </span>
                  {shown.originalPrice && (
                    <s aria-label={`Was ${shown.originalPrice}`}>
                      {shown.originalPrice}
                    </s>
                  )}
                </span>
              )}
              {course.duration && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {course.duration}
                </span>
              )}
            </p>
          )}
        </div>
        <ArrowButton />
      </div>
    </Link>
  );
}

export default function HvCourses() {
  const { t } = useV2Content();
  const courses = useCourseCards().slice(0, 4);

  return (
    <section id="courses" className="pb-20 lg:pb-32">
      <div className="mx-auto max-w-[1262px] px-5 sm:px-8">
        <Reveal className="mb-10 flex items-end justify-between gap-8 lg:mb-14">
          <h2 className="max-w-[640px] text-[32px] sm:text-[38px] lg:text-[44px]">
            {t("v2_home_courses_title")}
          </h2>
          <HvButton
            href={V2.courses}
            variant="outline"
            className="hidden shrink-0 md:inline-flex"
          >
            {t("v2_home_courses_button")}
          </HvButton>
        </Reveal>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:gap-5">
          {courses.map((course, i) => (
            <Reveal key={course.id} delay={(i % 2) * 120} className="h-full">
              <CourseItem course={course} index={i} />
            </Reveal>
          ))}
        </div>

        <HvButton
          href={V2.courses}
          variant="outline"
          className="mt-8 w-full md:hidden"
        >
          {t("v2_home_courses_button")}
        </HvButton>
      </div>
    </section>
  );
}
