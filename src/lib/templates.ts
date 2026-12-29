/**
 * Message template variable interpolation and spintax rendering engine.
 */

export type TemplateLeadContext = {
  first_name?: string | null;
  full_name?: string | null;
  company?: string | null;
  role?: string | null;
};

export const TEMPLATE_VARIABLES = [
  {
    key: "first_name",
    label: "First Name",
    token: "{{first_name}}",
    description: "Falls back to first word of full name, then 'there'",
  },
  {
    key: "full_name",
    label: "Full Name",
    token: "{{full_name}}",
    description: "Lead's full name",
  },
  {
    key: "company",
    label: "Company",
    token: "{{company}}",
    description: "Company or organization name",
  },
  {
    key: "role",
    label: "Role",
    token: "{{role}}",
    description: "Job title or role",
  },
] as const;

export const SAMPLE_TEMPLATE_LEAD: TemplateLeadContext = {
  first_name: "Tariq",
  full_name: "Tariq Al-Harthi",
  company: "Muscat Logistics",
  role: "Operations Director",
};

function getRandomIndex(length: number): number {
  return Math.floor(Math.random() * length);
}

function resolveFirstName(lead: TemplateLeadContext): string {
  const first = lead.first_name?.trim();
  if (first) return first;

  const full = lead.full_name?.trim();
  if (full) {
    const token = full.split(/\s+/)[0];
    if (token) return token;
  }

  return "there";
}

function resolveSpintax(input: string): string {
  let result = input;
  // Iteratively resolve innermost {a|b|c} groups (supports simple nesting).
  const spintaxPattern = /\{([^{}]*\|[^{}]*)\}/g;

  for (let pass = 0; pass < 5; pass++) {
    if (!spintaxPattern.test(result)) break;
    spintaxPattern.lastIndex = 0;
    result = result.replace(spintaxPattern, (_match, group: string) => {
      const options = group.split("|");
      return options[getRandomIndex(options.length)] ?? "";
    });
  }

  return result;
}

function cleanWhitespace(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();
}

/**
 * Renders a message template by replacing merge variables and resolving spintax groups.
 */
export function renderMessageTemplate(
  template: string,
  lead: TemplateLeadContext
): string {
  const firstName = resolveFirstName(lead);
  const fullName =
    lead.full_name?.trim() || lead.first_name?.trim() || "";
  const company = lead.company?.trim() ?? "";
  const role = lead.role?.trim() ?? "";

  const interpolated = template
    .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*full_name\s*\}\}/gi, fullName)
    .replace(/\{\{\s*company\s*\}\}/gi, company)
    .replace(/\{\{\s*role\s*\}\}/gi, role);

  const spun = resolveSpintax(interpolated);

  // Clean up stray spaces before punctuation introduced by empty variables (e.g. "at ,")
  const normalizedPunctuation = spun
    .replace(/[ \t]+([,.!?])/g, "$1")
    .replace(/([a-zA-Z0-9])\s+([;:])/g, "$1$2");

  return cleanWhitespace(normalizedPunctuation);
}
