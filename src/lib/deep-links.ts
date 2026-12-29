/**
 * Optional secondary launch link helpers.
 * Copy-First (Copy Message / Copy Number) remains the primary workflow.
 */

function digitsOnly(phoneE164: string): string {
  return phoneE164.replace(/\D/g, "");
}

export function buildWhatsAppWebUrl(
  phoneE164: string | null | undefined,
  message: string
): string | null {
  if (!phoneE164?.trim()) return null;
  const digits = digitsOnly(phoneE164);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppAndroidIntent(
  phoneE164: string | null | undefined,
  message: string,
  androidPackage: string | null | undefined
): string | null {
  if (!phoneE164?.trim()) return null;
  if (androidPackage !== "com.whatsapp" && androidPackage !== "com.whatsapp.w4b") {
    return null;
  }
  const digits = digitsOnly(phoneE164);
  if (!digits) return null;
  return `intent://send?phone=${digits}&text=${encodeURIComponent(message)}#Intent;scheme=whatsapp;package=${androidPackage};end;`;
}

export function buildLinkedInUrl(
  linkedinUrl: string | null | undefined
): string | null {
  const trimmed = linkedinUrl?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed.replace(/^\/+/, "")}`;
}

export function getAndroidPackageLabel(
  androidPackage: string | null | undefined
): string {
  if (androidPackage === "com.whatsapp") return "WhatsApp Personal";
  if (androidPackage === "com.whatsapp.w4b") return "WhatsApp Business";
  if (androidPackage === "chooser") return "Cloned / Work Profile";
  return "WhatsApp";
}
