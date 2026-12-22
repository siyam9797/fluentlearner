/**
 * The stored form of a phone number, identical to the old CRM so imported and new leads match:
 * Bangladesh mobiles become 01XXXXXXXXX, other countries +<digits>. Returns null when invalid.
 * Never guesses missing digits or expands scientific notation.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  const text = raw == null ? "" : String(raw).trim();
  if (!text || /[eE][+-]?\d+/.test(text)) return null;
  const compact = text.replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(compact)) return null;
  let m: RegExpMatchArray | null;
  if (
    (m = compact.match(/^(?:\+880|00880|880)(1[3-9]\d{8})$/)) ||
    (m = compact.match(/^0(1[3-9]\d{8})$/)) ||
    (m = compact.match(/^(1[3-9]\d{8})$/))
  )
    return `0${m[1]}`;
  if (/^(?:\+880|00880|880)/.test(compact) || /^0[1-9]/.test(compact)) return null;
  if ((m = compact.match(/^(?:\+|00)([1-9]\d{6,14})$/)) || (m = compact.match(/^([1-9]\d{7,14})$/)))
    return `+${m[1]}`;
  return null;
}

export interface WhatsAppE164Result {
  valid: boolean;
  e164: string | null;
  waId: string | null;
  reason?: string;
}

/** Strict international format for WhatsApp: +<country><number>, with Bangladesh mobiles checked. */
export function normalizeWhatsAppE164Phone(raw: unknown): WhatsAppE164Result {
  const text = raw == null ? "" : String(raw).trim();
  if (!text) return { valid: false, e164: null, waId: null, reason: "missing_phone" };
  if (/[eE][+-]?\d+/.test(text))
    return { valid: false, e164: null, waId: null, reason: "scientific_notation_corrupted" };
  const compact = text.replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(compact))
    return { valid: false, e164: null, waId: null, reason: "invalid_characters" };
  let match: RegExpMatchArray | null;
  if (
    (match = compact.match(/^(?:\+880|00880|880)(1[3-9]\d{8})$/)) ||
    (match = compact.match(/^0(1[3-9]\d{8})$/)) ||
    (match = compact.match(/^(1[3-9]\d{8})$/))
  ) {
    const digits = `880${match[1]}`;
    return { valid: true, e164: `+${digits}`, waId: digits };
  }
  if (/^(?:\+880|00880|880)/.test(compact) || /^0/.test(compact))
    return { valid: false, e164: null, waId: null, reason: "invalid_bd_or_local_phone" };
  if ((match = compact.match(/^(?:\+|00)([1-9]\d{7,14})$/)) || (match = compact.match(/^([1-9]\d{9,14})$/)))
    return { valid: true, e164: `+${match[1]}`, waId: match[1] };
  return { valid: false, e164: null, waId: null, reason: "unrecognized_phone_format" };
}
