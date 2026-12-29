/**
 * Phone, email, LinkedIn URL, country, and name normalization helpers for Hamsa.
 */

const CALLING_CODE_TO_COUNTRY: ReadonlyArray<readonly [string, string]> = [
  ["971", "AE"],
  ["968", "OM"],
  ["966", "SA"],
  ["965", "KW"],
  ["974", "QA"],
  ["973", "BH"],
  ["962", "JO"],
  ["961", "LB"],
  ["92", "PK"],
  ["91", "IN"],
  ["90", "TR"],
  ["86", "CN"],
  ["81", "JP"],
  ["65", "SG"],
  ["64", "NZ"],
  ["63", "PH"],
  ["62", "ID"],
  ["61", "AU"],
  ["60", "MY"],
  ["49", "DE"],
  ["44", "GB"],
  ["41", "CH"],
  ["39", "IT"],
  ["34", "ES"],
  ["33", "FR"],
  ["31", "NL"],
  ["27", "ZA"],
  ["20", "EG"],
  ["1", "US"],
];

const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  us: "US",
  usa: "US",
  "united states": "US",
  "united states of america": "US",
  om: "OM",
  omn: "OM",
  oman: "OM",
  "sultanate of oman": "OM",
  in: "IN",
  ind: "IN",
  india: "IN",
  ae: "AE",
  uae: "AE",
  "united arab emirates": "AE",
  sa: "SA",
  ksa: "SA",
  "saudi arabia": "SA",
  qa: "QA",
  qatar: "QA",
  kw: "KW",
  kuwait: "KW",
  bh: "BH",
  bahrain: "BH",
  jo: "JO",
  jordan: "JO",
  eg: "EG",
  egypt: "EG",
  gb: "GB",
  uk: "GB",
  "united kingdom": "GB",
  england: "GB",
  ca: "CA",
  canada: "CA",
  au: "AU",
  australia: "AU",
  de: "DE",
  germany: "DE",
  fr: "FR",
  france: "FR",
  sg: "SG",
  singapore: "SG",
  nl: "NL",
  netherlands: "NL",
  es: "ES",
  spain: "ES",
  it: "IT",
  italy: "IT",
  ch: "CH",
  switzerland: "CH",
  pk: "PK",
  pakistan: "PK",
  ph: "PH",
  philippines: "PH",
  my: "MY",
  malaysia: "MY",
  id: "ID",
  indonesia: "ID",
  nz: "NZ",
  "new zealand": "NZ",
  za: "ZA",
  "south africa": "ZA",
  tr: "TR",
  turkey: "TR",
};

const KNOWN_FULL_LENGTH_BY_CODE: Record<string, number[]> = {
  "968": [11], // +968 + 8 digits
  "971": [12], // +971 + 9 digits
  "966": [12], // +966 + 9 digits
  "965": [11], // +965 + 8 digits
  "974": [11], // +974 + 8 digits
  "973": [11], // +973 + 8 digits
  "91": [12], // +91 + 10 digits
  "1": [11], // +1 + 10 digits
  "44": [12], // +44 + 10 digits
  "65": [10], // +65 + 8 digits
  "61": [11], // +61 + 9 digits
  "92": [12], // +92 + 10 digits
};

export const DEFAULT_COUNTRY_PREFIX_OPTIONS = [
  { label: "No default prefix", value: "none" },
  { label: "United States (+1)", value: "+1" },
  { label: "Oman (+968)", value: "+968" },
  { label: "India (+91)", value: "+91" },
  { label: "UAE (+971)", value: "+971" },
  { label: "Saudi Arabia (+966)", value: "+966" },
  { label: "United Kingdom (+44)", value: "+44" },
  { label: "Qatar (+974)", value: "+974" },
  { label: "Kuwait (+965)", value: "+965" },
  { label: "Bahrain (+973)", value: "+973" },
  { label: "Singapore (+65)", value: "+65" },
  { label: "Australia (+61)", value: "+61" },
] as const;

function stripInvisibleAndFormatting(raw: string): string {
  return raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .trim();
}

function isValidE164Digits(digits: string): boolean {
  return digits.length >= 7 && digits.length <= 15 && !digits.startsWith("0");
}

function looksLikeFullInternationalNumber(
  digits: string,
  prefixDigits?: string
): boolean {
  if (prefixDigits) {
    const expected = KNOWN_FULL_LENGTH_BY_CODE[prefixDigits];
    if (
      digits.startsWith(prefixDigits) &&
      expected &&
      expected.includes(digits.length)
    ) {
      return true;
    }
    return false;
  }

  for (const [code, lengths] of Object.entries(KNOWN_FULL_LENGTH_BY_CODE)) {
    if (digits.startsWith(code) && lengths.includes(digits.length)) {
      return true;
    }
  }
  return false;
}

/**
 * Normalizes a raw phone string into clean E.164 format (e.g. "+96891234567").
 * Returns null if the input is empty or cannot be normalized to a valid E.164 number.
 */
export function normalizePhoneE164(
  raw: string | null | undefined,
  defaultCountryPrefix?: string | null
): string | null {
  if (!raw) return null;

  // Handle scientific notation occasionally produced by Excel exports? Only strip punctuation.
  const cleaned = stripInvisibleAndFormatting(raw);
  if (!cleaned) return null;

  // Strip extensions like "x123", "ext. 45"
  const withoutExt = cleaned.replace(/(?:ext\.?|extension|x)\s*\d+\s*$/i, "").trim();

  // Explicit leading "+"
  if (withoutExt.startsWith("+")) {
    const digits = withoutExt.replace(/\D/g, "");
    return isValidE164Digits(digits) ? `+${digits}` : null;
  }

  // Strip formatting characters
  const digitsOnly = withoutExt.replace(/\D/g, "");
  if (!digitsOnly) return null;

  // International "00" prefix
  if (digitsOnly.startsWith("00")) {
    const intlDigits = digitsOnly.slice(2);
    return isValidE164Digits(intlDigits) ? `+${intlDigits}` : null;
  }

  const normalizedPrefix =
    defaultCountryPrefix && defaultCountryPrefix !== "none"
      ? defaultCountryPrefix.replace(/\D/g, "")
      : "";

  if (normalizedPrefix) {
    // Already includes the default country calling code at full length
    if (looksLikeFullInternationalNumber(digitsOnly, normalizedPrefix)) {
      return isValidE164Digits(digitsOnly) ? `+${digitsOnly}` : null;
    }

    // Already looks like another full international number (only if >= 11 digits and matches known code)
    if (digitsOnly.length >= 11 && looksLikeFullInternationalNumber(digitsOnly)) {
      return isValidE164Digits(digitsOnly) ? `+${digitsOnly}` : null;
    }

    // Strip a single national trunk leading "0" (e.g. India 09876543210 -> 9876543210)
    const localDigits =
      normalizedPrefix !== "1" && digitsOnly.startsWith("0")
        ? digitsOnly.slice(1)
        : digitsOnly;

    const combined = `${normalizedPrefix}${localDigits}`;
    return isValidE164Digits(combined) ? `+${combined}` : null;
  }

  // No default country prefix supplied
  if (looksLikeFullInternationalNumber(digitsOnly)) {
    return isValidE164Digits(digitsOnly) ? `+${digitsOnly}` : null;
  }

  return null;
}

/**
 * Extracts a 2-letter uppercase ISO country code from an explicit country string
 * or falls back to inferring it from an E.164 phone number.
 */
export function extractCountryCode(
  phoneE164: string | null | undefined,
  explicitCountry?: string | null
): string | null {
  if (explicitCountry) {
    const trimmed = explicitCountry.trim();
    if (trimmed) {
      const mapped = COUNTRY_NAME_TO_CODE[trimmed.toLowerCase()];
      if (mapped) return mapped;
      if (/^[a-zA-Z]{2}$/.test(trimmed)) {
        return trimmed.toUpperCase();
      }
    }
  }

  if (phoneE164 && phoneE164.startsWith("+")) {
    const digits = phoneE164.slice(1);
    for (const [code, iso] of CALLING_CODE_TO_COUNTRY) {
      if (digits.startsWith(code)) {
        return iso;
      }
    }
  }

  return null;
}

/**
 * Trims and lowercases an email address, returning null if empty or malformed.
 */
export function normalizeEmail(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return null;
  return cleaned;
}

/**
 * Normalizes a LinkedIn profile/company URL:
 * lowercases host, strips query params & hash, removes trailing slash.
 */
export function normalizeLinkedinUrl(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed.replace(/^\/+/, "")}`;

  try {
    const url = new URL(withProtocol);
    const host = url.hostname.toLowerCase();
    if (!host.endsWith("linkedin.com")) {
      return null;
    }
    const cleanPath = url.pathname.replace(/\/+$/, "");
    if (!cleanPath || cleanPath === "/") {
      return null;
    }
    return `https://${host}${cleanPath}`;
  } catch {
    return null;
  }
}

/**
 * Returns the explicit first name if present, otherwise derives it from fullName.
 */
export function deriveFirstName(
  fullName: string | null | undefined,
  explicitFirstName?: string | null
): string | null {
  const first = explicitFirstName?.trim();
  if (first) return first;
  const full = fullName?.trim();
  if (!full) return null;
  const token = full.split(/\s+/)[0];
  return token || null;
}
