/** v2 Privacy, Terms and Refund pages. Text and the approval switch are in lib/legalPages.ts. */
import { Mail, MapPin, Phone } from "lucide-react";
import HvLayout, { HvPageHeader } from "@/components/home-v2/HvLayout";
import { DecorSquare } from "@/components/home-v2/primitives";
import { useV2Content } from "@/components/home-v2/useV2Content";
import { LEGAL_PAGES_APPROVED, type LegalPage } from "@/lib/legalPages";

export default function V2Legal({ page }: { page: LegalPage }) {
  const ss = useV2Content();
  const contents = [...page.sections, { id: "contact", title: "Contact" }];

  return (
    <HvLayout>
      <HvPageHeader
        crumbs={[{ label: page.label }]}
        title={page.title}
        description={page.description}
      />

      <section className="pb-20 pt-12 lg:pb-32 lg:pt-16">
        <div className="mx-auto grid max-w-[1262px] gap-12 px-5 sm:px-8 lg:grid-cols-[280px_1fr] lg:gap-16">
          <nav
            aria-label="On this page"
            className="lg:sticky lg:top-28 lg:self-start"
          >
            <p className="mb-4 font-medium">On this page</p>
            <ul className="flex flex-col gap-2.5">
              {contents.map(section => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="text-ink/75 transition-colors hover:text-brand-red"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex min-w-0 max-w-[760px] flex-col gap-12">
            {!LEGAL_PAGES_APPROVED && (
              <p
                role="note"
                className="rounded-[var(--radius-card)] bg-brand-red p-5 text-white"
              >
                <strong className="font-semibold">
                  Draft, not approved and not public.
                </strong>{" "}
                Plain text describes what the website does today; please confirm
                it. Dashed boxes need details or a decision from you.
              </p>
            )}

            {page.sections.map(section => (
              <section key={section.id} id={section.id}>
                <h2 className="mb-5 flex items-center gap-3 text-[26px] lg:text-[30px]">
                  <DecorSquare />
                  {section.title}
                </h2>
                {section.facts?.map(fact => (
                  <p
                    key={fact}
                    lang={section.lang}
                    className="mb-4 text-lg leading-relaxed text-ink/80"
                  >
                    {fact}
                  </p>
                ))}
                {section.needed && (
                  <div className="rounded-[var(--radius-card)] border-2 border-dashed border-brand-red p-5">
                    <p className="font-semibold text-brand-red">
                      Needed from FluentLearner
                    </p>
                    <ul className="mt-3 flex list-disc flex-col gap-2 pl-5">
                      {section.needed.map(item => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            ))}

            <section id="contact">
              <h2 className="mb-5 flex items-center gap-3 text-[26px] lg:text-[30px]">
                <DecorSquare />
                Contact
              </h2>
              <ul className="flex flex-col gap-3 text-lg text-ink/80">
                <li className="flex items-start gap-3">
                  <Phone
                    className="mt-1.5 h-4 w-4 flex-none"
                    aria-hidden="true"
                  />
                  <a
                    href={`tel:${ss.contactPhone.replace(/[\s-]/g, "")}`}
                    className="transition-colors hover:text-brand-red"
                  >
                    {ss.contactPhone}
                  </a>
                </li>
                <li className="flex items-start gap-3">
                  <Mail
                    className="mt-1.5 h-4 w-4 flex-none"
                    aria-hidden="true"
                  />
                  <a
                    href={`mailto:${ss.contactEmail}`}
                    className="break-all transition-colors hover:text-brand-red"
                  >
                    {ss.contactEmail}
                  </a>
                </li>
                <li className="flex items-start gap-3">
                  <MapPin
                    className="mt-1.5 h-4 w-4 flex-none"
                    aria-hidden="true"
                  />
                  {ss.contactAddress}
                </li>
              </ul>
            </section>
          </div>
        </div>
      </section>
    </HvLayout>
  );
}
