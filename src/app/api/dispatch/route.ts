import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { deriveFirstName } from "@/lib/phone";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTelegramTaskAlert } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AUTO_STOP_STATUSES = new Set(["replied", "booked", "dnc"]);
const MAX_BATCH_SIZE = 10;

type JoinedLead = {
  id: string;
  first_name: string | null;
  full_name: string;
  company: string | null;
  global_status: string;
};

type JoinedSender = {
  id: string;
  label: string;
  is_active: boolean;
};

type DueTaskRow = {
  id: string;
  channel: string;
  scheduled_for: string;
  lead_id: string;
  sender_account_id: string;
  lead: JoinedLead | JoinedLead[] | null;
  sender_account: JoinedSender | JoinedSender[] | null;
};

function unwrapRelation<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function verifyBearerSecret(
  authHeader: string | null,
  expectedSecret: string | undefined
): boolean {
  if (!expectedSecret || !authHeader) return false;
  if (!authHeader.startsWith("Bearer ")) return false;

  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) return false;

  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export async function GET(request: NextRequest) {
  if (
    !verifyBearerSecret(
      request.headers.get("authorization"),
      process.env.CRON_SECRET
    )
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  const nowIso = new Date().toISOString();

  const { data, error: queryError } = await supabase
    .from("outreach_tasks")
    .select(
      `
      id,
      channel,
      scheduled_for,
      lead_id,
      sender_account_id,
      lead:leads!outreach_tasks_lead_id_fkey (
        id,
        first_name,
        full_name,
        company,
        global_status
      ),
      sender_account:sender_accounts!outreach_tasks_sender_account_id_fkey (
        id,
        label,
        is_active
      )
      `
    )
    .eq("status", "queued")
    .lte("scheduled_for", nowIso)
    .order("scheduled_for", { ascending: true })
    .limit(MAX_BATCH_SIZE);

  if (queryError) {
    return NextResponse.json(
      { error: `Failed to query due tasks: ${queryError.message}` },
      { status: 500 }
    );
  }

  const dueTasks = (data ?? []) as DueTaskRow[];
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    request.nextUrl.origin) as string;

  let notified = 0;
  let autoCancelled = 0;
  let skippedPaused = 0;
  let failed = 0;
  const errors: Array<{ taskId: string; error: string }> = [];

  for (const task of dueTasks) {
    const lead = unwrapRelation(task.lead);
    const sender = unwrapRelation(task.sender_account);

    // Safety guard 1: auto-cancel if the lead is missing or already stopped.
    if (!lead || AUTO_STOP_STATUSES.has(lead.global_status)) {
      const { data: cancelled, error: cancelError } = await supabase
        .from("outreach_tasks")
        .update({ status: "cancelled" })
        .eq("id", task.id)
        .eq("status", "queued")
        .select("id")
        .maybeSingle();

      if (cancelError) {
        failed += 1;
        errors.push({ taskId: task.id, error: cancelError.message });
      } else if (cancelled) {
        autoCancelled += 1;
      }
      continue;
    }

    // Safety guard 2: leave tasks queued when sender account is paused.
    if (!sender || sender.is_active === false) {
      skippedPaused += 1;
      continue;
    }

    // Atomically claim the task so overlapping cron runs cannot double-ping.
    const { data: claimed, error: claimError } = await supabase
      .from("outreach_tasks")
      .update({ status: "notified" })
      .eq("id", task.id)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();

    if (claimError) {
      failed += 1;
      errors.push({ taskId: task.id, error: claimError.message });
      continue;
    }

    if (!claimed) {
      // Another invocation already claimed or modified this task.
      continue;
    }

    const leadFirstName =
      deriveFirstName(lead.full_name, lead.first_name) ?? "Lead";

    try {
      await sendTelegramTaskAlert({
        taskId: task.id,
        senderLabel: sender.label,
        channel: task.channel,
        leadFirstName,
        company: lead.company,
        appUrl,
      });
      notified += 1;
    } catch (err) {
      // Roll back so a subsequent cron invocation can retry cleanly.
      await supabase
        .from("outreach_tasks")
        .update({ status: "queued" })
        .eq("id", task.id)
        .eq("status", "notified");

      failed += 1;
      errors.push({
        taskId: task.id,
        error: err instanceof Error ? err.message : "Telegram dispatch failed",
      });
    }
  }

  return NextResponse.json({
    checked: dueTasks.length,
    notified,
    autoCancelled,
    skippedPaused,
    failed,
    errors,
  });
}
