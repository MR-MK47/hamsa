"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  AUTO_STOP_STATUSES,
  LEAD_STATUSES,
  type LeadStatus,
} from "@/lib/constants";
import {
  deriveFirstName,
  extractCountryCode,
  normalizeEmail,
  normalizeLinkedinUrl,
  normalizePhoneE164,
} from "@/lib/phone";
import type { Tables, TablesInsert } from "@/types/database";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type LeadInput = {
  full_name: string;
  first_name?: string | null;
  company?: string | null;
  role?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedin_url?: string | null;
  country_code?: string | null;
  notes?: string | null;
  default_country_prefix?: string | null;
};

export type ImportReport = {
  totalRows: number;
  inserted: number;
  skippedDuplicates: number;
  skippedInvalid: number;
};

type ActivityChannel = "whatsapp" | "linkedin" | "email";

const VALID_ACTIVITY_CHANNELS: ReadonlySet<string> = new Set([
  "whatsapp",
  "linkedin",
  "email",
]);

function isLeadStatus(value: string): value is LeadStatus {
  return (LEAD_STATUSES as readonly string[]).includes(value);
}

function pickDefaultActivityChannel(lead: {
  phone_e164?: string | null;
  linkedin_url?: string | null;
  email?: string | null;
}): ActivityChannel {
  if (lead.phone_e164) return "whatsapp";
  if (lead.linkedin_url) return "linkedin";
  return "email";
}

function mapUniqueViolationMessage(message: string): string {
  if (message.includes("leads_owner_email_unique")) {
    return "A lead with this email already exists.";
  }
  if (message.includes("leads_owner_phone_unique")) {
    return "A lead with this phone number already exists.";
  }
  if (message.includes("leads_owner_linkedin_unique")) {
    return "A lead with this LinkedIn URL already exists.";
  }
  return "A duplicate lead already exists.";
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase: null, user: null, error: "Unauthorized. Please sign in." };
  }

  return { supabase, user, error: null };
}

function normalizeLeadFields(input: LeadInput) {
  const fullName = input.full_name.trim();
  const firstName = deriveFirstName(fullName, input.first_name);
  const company = input.company?.trim() || null;
  const role = input.role?.trim() || null;
  const rawEmail = input.email?.trim() || "";
  const email = normalizeEmail(rawEmail);
  const rawPhone = input.phone?.trim() || "";
  const phoneE164 = normalizePhoneE164(rawPhone, input.default_country_prefix);
  const rawLinkedin = input.linkedin_url?.trim() || "";
  const linkedinUrl = normalizeLinkedinUrl(rawLinkedin);
  const countryCode = extractCountryCode(phoneE164, input.country_code);
  const notes = input.notes?.trim() || null;

  return {
    fullName,
    firstName,
    company,
    role,
    rawEmail,
    email,
    rawPhone,
    phoneE164,
    rawLinkedin,
    linkedinUrl,
    countryCode,
    notes,
  };
}

export async function createLead(
  input: LeadInput
): Promise<ActionResult<{ id: string }>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const normalized = normalizeLeadFields(input);

  if (!normalized.fullName) {
    return { ok: false, error: "Full name is required." };
  }
  if (normalized.rawEmail && !normalized.email) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (normalized.rawPhone && !normalized.phoneE164) {
    return {
      ok: false,
      error:
        "Could not normalize phone number to E.164. Include a country code like +1, +968, or +91.",
    };
  }
  if (normalized.rawLinkedin && !normalized.linkedinUrl) {
    return { ok: false, error: "Please enter a valid linkedin.com URL." };
  }

  const { data, error } = await supabase
    .from("leads")
    .insert({
      owner_id: user.id,
      full_name: normalized.fullName,
      first_name: normalized.firstName,
      company: normalized.company,
      role: normalized.role,
      email: normalized.email,
      phone_e164: normalized.phoneE164,
      linkedin_url: normalized.linkedinUrl,
      country_code: normalized.countryCode,
      notes: normalized.notes,
      global_status: "new",
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: mapUniqueViolationMessage(error.message) };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/leads");
  return { ok: true, data: { id: data.id } };
}

export async function updateLead(
  leadId: string,
  input: LeadInput
): Promise<ActionResult<Tables<"leads">>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const normalized = normalizeLeadFields(input);

  if (!normalized.fullName) {
    return { ok: false, error: "Full name is required." };
  }
  if (normalized.rawEmail && !normalized.email) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (normalized.rawPhone && !normalized.phoneE164) {
    return {
      ok: false,
      error:
        "Could not normalize phone number to E.164. Include a country code like +1, +968, or +91.",
    };
  }
  if (normalized.rawLinkedin && !normalized.linkedinUrl) {
    return { ok: false, error: "Please enter a valid linkedin.com URL." };
  }

  const { data, error } = await supabase
    .from("leads")
    .update({
      full_name: normalized.fullName,
      first_name: normalized.firstName,
      company: normalized.company,
      role: normalized.role,
      email: normalized.email,
      phone_e164: normalized.phoneE164,
      linkedin_url: normalized.linkedinUrl,
      country_code: normalized.countryCode,
      notes: normalized.notes,
    })
    .eq("id", leadId)
    .eq("owner_id", user.id)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: mapUniqueViolationMessage(error.message) };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return { ok: true, data };
}

export async function updateLeadStatus(
  leadId: string,
  newStatus: string
): Promise<ActionResult<{ status: LeadStatus; cancelledTasks: number }>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  if (!isLeadStatus(newStatus)) {
    return { ok: false, error: "Invalid lead status." };
  }

  const { data: existingLead, error: fetchError } = await supabase
    .from("leads")
    .select("id, global_status, phone_e164, linkedin_url, email")
    .eq("id", leadId)
    .eq("owner_id", user.id)
    .single();

  if (fetchError || !existingLead) {
    return { ok: false, error: "Lead not found." };
  }

  const previousStatus = existingLead.global_status;

  const { error: updateError } = await supabase
    .from("leads")
    .update({ global_status: newStatus })
    .eq("id", leadId)
    .eq("owner_id", user.id);

  if (updateError) {
    return { ok: false, error: updateError.message };
  }

  let cancelledTasks = 0;
  if (AUTO_STOP_STATUSES.has(newStatus)) {
    const { data: cancelled, error: cancelError } = await supabase
      .from("outreach_tasks")
      .update({ status: "cancelled" })
      .eq("lead_id", leadId)
      .eq("owner_id", user.id)
      .in("status", ["queued", "notified"])
      .select("id");

    if (cancelError) {
      return { ok: false, error: cancelError.message };
    }
    cancelledTasks = cancelled?.length ?? 0;
  }

  const channel = pickDefaultActivityChannel(existingLead);
  const summaryParts = [
    `Status changed from ${previousStatus} to ${newStatus}.`,
  ];
  if (cancelledTasks > 0) {
    summaryParts.push(
      `Auto-stop cancelled ${cancelledTasks} queued/notified task${cancelledTasks === 1 ? "" : "s"}.`
    );
  }

  const { error: logError } = await supabase.from("activity_logs").insert({
    owner_id: user.id,
    lead_id: leadId,
    channel,
    event_type: AUTO_STOP_STATUSES.has(newStatus)
      ? "status_auto_stop"
      : "status_changed",
    payload_text: summaryParts.join(" "),
  });

  if (logError) {
    return { ok: false, error: logError.message };
  }

  revalidatePath("/");
  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return { ok: true, data: { status: newStatus, cancelledTasks } };
}

export async function deleteLead(leadId: string): Promise<ActionResult> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const { error } = await supabase
    .from("leads")
    .delete()
    .eq("id", leadId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/leads");
  return { ok: true, data: undefined };
}

export async function addLeadNote(
  leadId: string,
  channel: string,
  noteText: string
): Promise<ActionResult<Tables<"activity_logs">>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const trimmed = noteText.trim();
  if (!trimmed) {
    return { ok: false, error: "Note text cannot be empty." };
  }

  const safeChannel: ActivityChannel = VALID_ACTIVITY_CHANNELS.has(channel)
    ? (channel as ActivityChannel)
    : "whatsapp";

  const { data, error } = await supabase
    .from("activity_logs")
    .insert({
      owner_id: user.id,
      lead_id: leadId,
      channel: safeChannel,
      event_type: "manual_note",
      payload_text: trimmed,
    })
    .select("*")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/leads/${leadId}`);
  return { ok: true, data };
}

export type ImportLeadRow = {
  full_name: string;
  first_name?: string | null;
  company?: string | null;
  role?: string | null;
  email?: string | null;
  phone_e164?: string | null;
  linkedin_url?: string | null;
  country_code?: string | null;
  notes?: string | null;
};

export async function importLeadsBatch(
  rows: ImportLeadRow[],
  defaultCountryPrefix?: string | null
): Promise<ActionResult<ImportReport>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: "No rows provided for import." };
  }

  const existingEmails = new Set<string>();
  const existingPhones = new Set<string>();
  const existingLinkedins = new Set<string>();

  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from("leads")
      .select("email, phone_e164, linkedin_url")
      .eq("owner_id", user.id)
      .range(offset, offset + pageSize - 1);

    if (error) {
      return { ok: false, error: error.message };
    }

    for (const row of data ?? []) {
      if (row.email) existingEmails.add(row.email.trim().toLowerCase());
      if (row.phone_e164) existingPhones.add(row.phone_e164.trim());
      if (row.linkedin_url) {
        const normLi = normalizeLinkedinUrl(row.linkedin_url);
        existingLinkedins.add(normLi ?? row.linkedin_url.trim().toLowerCase());
      }
    }

    if (!data || data.length < pageSize) break;
    offset += pageSize;
  }

  let skippedInvalid = 0;
  let skippedDuplicates = 0;
  const toInsert: TablesInsert<"leads">[] = [];

  for (const raw of rows) {
    const fullName = raw.full_name?.trim() ?? "";
    if (!fullName) {
      skippedInvalid += 1;
      continue;
    }

    const email = normalizeEmail(raw.email);
    const phoneE164 = normalizePhoneE164(raw.phone_e164, defaultCountryPrefix);
    const linkedinUrl = normalizeLinkedinUrl(raw.linkedin_url);
    const countryCode = extractCountryCode(phoneE164, raw.country_code);
    const firstName = deriveFirstName(fullName, raw.first_name);

    const isDuplicate =
      (email !== null && existingEmails.has(email)) ||
      (phoneE164 !== null && existingPhones.has(phoneE164)) ||
      (linkedinUrl !== null && existingLinkedins.has(linkedinUrl));

    if (isDuplicate) {
      skippedDuplicates += 1;
      continue;
    }

    if (email) existingEmails.add(email);
    if (phoneE164) existingPhones.add(phoneE164);
    if (linkedinUrl) existingLinkedins.add(linkedinUrl);

    toInsert.push({
      owner_id: user.id,
      full_name: fullName,
      first_name: firstName,
      company: raw.company?.trim() || null,
      role: raw.role?.trim() || null,
      email,
      phone_e164: phoneE164,
      linkedin_url: linkedinUrl,
      country_code: countryCode,
      notes: raw.notes?.trim() || null,
      global_status: "new",
    });
  }

  let inserted = 0;
  const chunkSize = 100;

  for (let i = 0; i < toInsert.length; i += chunkSize) {
    const chunk = toInsert.slice(i, i + chunkSize);
    const { error } = await supabase.from("leads").insert(chunk);

    if (!error) {
      inserted += chunk.length;
      continue;
    }

    // Fallback to row-by-row if a concurrent duplicate caused a chunk conflict
    if (error.code === "23505") {
      for (const item of chunk) {
        const { error: singleError } = await supabase
          .from("leads")
          .insert(item);
        if (!singleError) {
          inserted += 1;
        } else if (singleError.code === "23505") {
          skippedDuplicates += 1;
        } else {
          return { ok: false, error: singleError.message };
        }
      }
      continue;
    }

    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/leads");

  return {
    ok: true,
    data: {
      totalRows: rows.length,
      inserted,
      skippedDuplicates,
      skippedInvalid,
    },
  };
}
