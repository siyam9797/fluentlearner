/**
 * Privacy, Terms and Refund pages. DRAFT: the owner has not approved any of this text.
 *
 * `facts` describe what the website's code already does, so the owner can confirm them.
 * `needed` lists what only the owner can supply. Nothing here states a policy that was not given.
 *
 * To publish: replace every `needed` entry with approved text in `facts`, then set
 * LEGAL_PAGES_APPROVED to true. That opens the pages, footer links, search data and sitemap entries.
 */
export const LEGAL_PAGES_APPROVED: boolean = false;

/** Until approval the pages and links exist only on a local dev server, for review. */
export const LEGAL_PAGES_VISIBLE =
  LEGAL_PAGES_APPROVED || process.env.NODE_ENV !== "production";

export type LegalSection = {
  id: string;
  title: string;
  facts?: string[];
  needed?: string[];
};

export type LegalPage = {
  path: string;
  /** Footer link and breadcrumb. */
  label: string;
  title: string;
  description: string;
  sections: LegalSection[];
};

const BUSINESS_DETAILS: LegalSection = {
  id: "who-we-are",
  title: "Who we are",
  needed: [
    "Registered business name",
    "Trade licence or registration number",
    "Registered address",
    "Date this page takes effect",
  ],
};

// Empty in production until approval, so the build drops the draft text from the public scripts.
export const LEGAL_PAGES: LegalPage[] = !LEGAL_PAGES_VISIBLE
  ? []
  : [
      {
        path: "/privacy-policy",
        label: "Privacy Policy",
        title: "Privacy Policy",
        description:
          "What information FluentLearner collects and how it is used.",
        sections: [
          BUSINESS_DETAILS,
          {
            id: "information",
            title: "Information the website collects",
            facts: [
              "Online enrollment asks for a name, mobile number and email address.",
              "For each online payment, the website stores the transaction ID, amount, payment method and the paying mobile number when the gateway sends it. Payment itself happens on the bKash or SSLCommerz checkout page.",
              "The student portal stores test answers, scores and feedback, Speaking recordings and transcripts, the target band and a profile photo if one is added.",
              "The sales team keeps contact details and call notes for people who ask about courses.",
              "The contact page form opens WhatsApp with the message filled in. The website does not store that message.",
            ],
            needed: [
              "Any information collected outside the website, such as in class, by phone or on paper",
            ],
          },
          {
            id: "use",
            title: "How information is used",
            needed: [
              "The purposes you use this information for",
              "Whether you send marketing messages, and how people agree to and stop them",
            ],
          },
          {
            id: "sharing",
            title: "Services that receive information",
            facts: [
              "bKash and SSLCommerz process online payments.",
              "When Meta tracking is switched on, Meta receives page visits with the visitor's IP address and browser details. For purchases it also receives the amount and a scrambled (hashed) email and mobile number.",
              "When AI marking is switched on, Writing answers and Speaking transcripts are sent to Anthropic or Google for marking.",
              "Course videos are embedded from YouTube.",
            ],
            needed: ["Anyone else you share student information with"],
          },
          {
            id: "cookies",
            title: "Cookies",
            facts: [
              "A sign-in cookie keeps students and staff signed in for up to one year.",
              "After a new student pays, a cookie lasting 15 minutes lets the confirmation page show the new password.",
              "Meta may set its own cookies when Meta tracking is switched on.",
            ],
            needed: ["Whether you will ask visitors for cookie consent"],
          },
          {
            id: "retention",
            title: "How long information is kept",
            needed: [
              "How long you keep student accounts, recordings, payment records and sales enquiries",
            ],
          },
          {
            id: "choices",
            title: "Access, correction and deletion",
            needed: [
              "How a student asks to see, correct or delete their information, and how soon you reply",
              "Your rule for students under 18, including parent or guardian consent",
            ],
          },
        ],
      },
      {
        path: "/terms",
        label: "Terms & Conditions",
        title: "Terms & Conditions",
        description:
          "The terms for FluentLearner courses and the student portal.",
        sections: [
          BUSINESS_DETAILS,
          {
            id: "enrollment",
            title: "Enrollment and student accounts",
            facts: [
              "Paying online for a course creates a student account for the email address given, or adds the course to the account that already uses it.",
            ],
            needed: [
              "Who can enroll, including any minimum age or English level",
              "When a place in a batch is confirmed",
            ],
          },
          {
            id: "fees",
            title: "Fees and payment",
            facts: [
              "Course fees are shown in Bangladeshi taka on each course page.",
              "Online payment is through bKash, or through SSLCommerz for Nagad, Rocket and cards.",
              "A special offer price ends at the time shown on the course page.",
            ],
            needed: [
              "Instalment terms and what happens after a missed payment",
              "Whether fees include tax or VAT",
            ],
          },
          {
            id: "classes",
            title: "Classes and course access",
            needed: [
              "Your rule for missed, moved or cancelled classes",
              "How long access to recordings and the portal lasts for each course",
              "When you may change a mentor, schedule or batch",
            ],
          },
          {
            id: "conduct",
            title: "Use of the portal and materials",
            needed: [
              "Your rule on sharing accounts, recordings or course materials",
              "When you may suspend or close an account",
            ],
          },
          {
            id: "results",
            title: "Results and target bands",
            needed: [
              "What a target band means, and whether you offer any score guarantee and on what conditions",
            ],
          },
          {
            id: "law",
            title: "Liability, disputes and governing law",
            needed: [
              "Wording approved by your legal adviser",
              "How a student raises a complaint",
            ],
          },
        ],
      },
      {
        path: "/refund-policy",
        label: "Refund Policy",
        title: "Refund Policy",
        description: "How refunds work for FluentLearner courses.",
        sections: [
          BUSINESS_DETAILS,
          {
            id: "eligibility",
            title: "When a refund is available",
            needed: [
              "Whether you give refunds, and in which cases",
              "The time limit, such as days after payment or number of classes attended",
              "Anything that is never refunded",
            ],
          },
          {
            id: "cancelled",
            title: "If FluentLearner cancels or moves a batch",
            needed: ["What the student is offered: refund, transfer or credit"],
          },
          {
            id: "transfer",
            title: "Changing batch or course",
            needed: [
              "Whether a student can transfer, the deadline and any fee",
            ],
          },
          {
            id: "request",
            title: "How to request a refund",
            needed: [
              "Where to send the request and what to include",
              "Who decides, and how soon you reply",
            ],
          },
          {
            id: "payment",
            title: "How refunds are paid",
            needed: [
              "The refund method and how many days it takes",
              "Whether gateway charges are deducted",
              "How instalments and discounted fees are handled",
            ],
          },
        ],
      },
    ];

export const findLegalPage = (path: string) =>
  LEGAL_PAGES.find(page => page.path === path);
