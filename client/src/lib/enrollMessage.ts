/**
 * The WhatsApp message behind "Enroll on WhatsApp". It carries the course and the
 * student's name only: never the phone number or email they typed.
 */
export function enrollMessage(course?: string | null, name?: string | null) {
  const courseName = clean(course) || "a course";
  const studentName = clean(name);
  return [
    `Assalamu Alaikum, I want to enroll in ${courseName}.`,
    studentName && `My name is ${studentName}.`,
    "Please share the payment options.",
  ]
    .filter(Boolean)
    .join(" ");
}

export const enrollLink = (
  number: string,
  course?: string | null,
  name?: string | null
) =>
  `https://wa.me/${number}?text=${encodeURIComponent(enrollMessage(course, name))}`;

// Half a character (a lone surrogate) would make encodeURIComponent throw.
const clean = (value?: string | null) =>
  (value ?? "")
    .replace(/\p{Surrogate}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
