import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { normalizeEmail } from "@/lib/phone";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_SENT_EVENTS = new Set(["EMAIL_SENT", "UNIBOX_EMAIL_SENT"]);
const EMAIL_REPLY_EVENTS = new Set([
  "ALL_EMAIL_REPLIES",
  "FIRST_EMAIL_REPLIES",
  "ALL_POSITIVE_REPLIES",
  "ALL_SUBSEQUENCE_REPLIES",
  "LEAD_MARKED_AS_INTERESTED",
]);
const EMAIL_BOOKED_EVENTS = new Set([
  "LEAD_MARKED_AS_MEETING_BOOKED",
  "LEAD_MARKED_AS_MEETING_COMPLETED",
]);
const EMAIL_DNC_EVENTS = new Set([
  "LEAD_MARKED_AS_NOT_INTERESTED",
  "LEAD_MARKED_AS_WRONG_PERSON",
  "LEAD_MARKED_AS_CLOSED",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function verifyHmacSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string | undefined
): boolean {
  if (!secret || !signatureHeader) return false;

  const cleaned = signatureHeader
    .trim()
    .replace(/^sha256=/i, "")
    .toLowerCase();

  if (!/^[0-9a-f]{64}$/.test(cleaned)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(cleaned, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function buildPayloadSummary(payload: Record<string, unknown>, rawEvent: string): string {
  const subject =
    asNonEmptyString(payload.subject) ??
    asNonEmptyString(payload.email_subject);
  const snippet =
    asNonEmptyString(payload.snippet) ??
    asNonEmptyString(payload.body_preview) ??
    asNonEmptyString(payload.text_body) ??
    asNonEmptyString(payload.reply_text) ??
    asNonEmptyString(payload.message);

  const parts: string[] = [];
  if (subject) parts.push(`Subject: ${subject}`);
  if (snippet) {
    const compact = snippet.replace(/\s+/g, " ").trim();
    parts.push(compact.length > 400 ? `${compact.slice(0, 400)}...` : compact);
  }

  if (parts.length > 0) {
    return parts.join("\n");
  }

  return `PlusVibe event: ${rawEvent}`;
}

type MappedEvent = {
  logEventType: string;
  nextStatus: "in_progress" | "replied" | "booked" | "dnc" | null;
  autoStop: boolean;
};

function mapPlusVibeEvent(eventType: string): MappedEvent {
  if (EMAIL_SENT_EVENTS.has(eventType)) {
    return {
      logEventType: "email_sent",
      nextStatus: "in_progress",
      autoStop: false,
    };
  }
  if (EMAIL_REPLY_EVENTS.has(eventType)) {
    return {
      logEventType: "email_replied",
      nextStatus: "replied",
      autoStop: true,
    };
  }
  if (EMAIL_BOOKED_EVENTS.has(eventType)) {
    return {
      logEventType: "email_meeting_booked",
      nextStatus: "booked",
      autoStop: true,
    };
  }
  if (EMAIL_DNC_EVENTS.has(eventType)) {
    return {
      logEventType: "email_dnc",
      nextStatus: "dnc",
      autoStop: true,
    };
  }
  if (eventType === "BOUNCED_EMAIL") {
    return {
      logEventType: "email_bounced",
      nextStatus: null,
      autoStop: false,
    };
  }
  return {
    logEventType: eventType.toLowerCase(),
    nextStatus: null,
    autoStop: false,
  };
}

function shouldApplyStatus(
  currentStatus: string,
  nextStatus: "in_progress" | "replied" | "booked" | "dnc"
): boolean {
  if (nextStatus === "in_progress") {
    return currentStatus === "new";
  }
  if (nextStatus === "replied") {
    return currentStatus !== "booked" && currentStatus !== "dnc";
  }
  // 'booked' and 'dnc' always apply when different.
  return currentStatus !== nextStatus;
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  if (
    !verifyHmacSignature(
      rawBody,
      request.headers.get("signature"),
      process.env.PLUSVIBE_WEBHOOK_SECRET
    )
  ) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isRecord(parsed)) {
    return NextResponse.json(
      { error: "Webhook payload must be a JSON object" },
      { status: 400 }
    );
  }

  const supabase = createAdminClient();

  const externalEventId =
    asNonEmptyString(request.headers.get("x-event-id")) ??
    asNonEmptyString(parsed.event_id) ??
    asNonEmptyString(parsed.id);

  if (externalEventId) {
    const { data: existing, error: dupCheckError } = await supabase
      .from("activity_logs")
      .select("id")
      .eq("external_event_id", externalEventId)
      .maybeSingle();

    if (dupCheckError) {
      return NextResponse.json(
        { error: `Failed idempotency check: ${dupCheckError.message}` },
        { status: 500 }
      );
    }

    if (existing) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
  }

  const rawEventType =
    asNonEmptyString(parsed.webhook_event) ??
    asNonEmptyString(parsed.event_type) ??
    asNonEmptyString(parsed.event) ??
    "UNKNOWN_EVENT";
  const eventType = rawEventType.toUpperCase();

  const leadObj = isRecord(parsed.lead) ? parsed.lead : null;
  const rawEmail =
    asNonEmptyString(parsed.lead_email) ??
    asNonEmptyString(parsed.email) ??
    asNonEmptyString(parsed.to_email) ??
    asNonEmptyString(parsed.recipient_email) ??
    (leadObj ? asNonEmptyString(leadObj.email) : null);

  const normalizedEmail = normalizeEmail(rawEmail);
  if (!normalizedEmail) {
    return NextResponse.json({
      ok: true,
      ignored: true,
      reason: "lead_not_found",
    });
  }

  const { data: lead, error: leadError } = await supabase
    .from("leads")
    .select("id, owner_id, global_status")
    .ilike("email", escapeIlikePattern(normalizedEmail))
    .limit(1)
    .maybeSingle();

  if (leadError) {
    return NextResponse.json(
      { error: `Failed to look up lead: ${leadError.message}` },
      { status: 500 }
    );
  }

  if (!lead) {
    return NextResponse.json({
      ok: true,
      ignored: true,
      reason: "lead_not_found",
    });
  }

  const mapped = mapPlusVibeEvent(eventType);
  const payloadText = buildPayloadSummary(parsed, rawEventType);

  // Insert activity log first so concurrent duplicate webhooks collide on the unique index.
  const { error: logError } = await supabase.from("activity_logs").insert({
    owner_id: lead.owner_id,
    lead_id: lead.id,
    channel: "email",
    event_type: mapped.logEventType,
    payload_text: payloadText,
    external_event_id: externalEventId,
  });

  if (logError) {
    if (logError.code === "23505" && externalEventId) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    return NextResponse.json(
      { error: `Failed to record activity log: ${logError.message}` },
      { status: 500 }
    );
  }

  if (mapped.nextStatus && shouldApplyStatus(lead.global_status, mapped.nextStatus)) {
    const { error: statusError } = await supabase
      .from("leads")
      .update({
        global_status: mapped.nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", lead.id)
      .eq("owner_id", lead.owner_id);

    if (statusError) {
      return NextResponse.json(
        { error: `Failed to update lead status: ${statusError.message}` },
        { status: 500 }
      );
    }
  }

  let cancelledTasks = 0;
  if (mapped.autoStop) {
    const { data: cancelledRows, error: cancelError } = await supabase
      .from("outreach_tasks")
      .update({ status: "cancelled" })
      .eq("lead_id", lead.id)
      .eq("owner_id", lead.owner_id)
      .in("status", ["queued", "notified"])
      .select("id");

    if (cancelError) {
      return NextResponse.json(
        { error: `Failed to cancel queued tasks: ${cancelError.message}` },
        { status: 500 }
      );
    }

    cancelledTasks = cancelledRows?.length ?? 0;
  }

  return NextResponse.json({
    ok: true,
    leadId: lead.id,
    eventType: mapped.logEventType,
    cancelledTasks,
  });
}
