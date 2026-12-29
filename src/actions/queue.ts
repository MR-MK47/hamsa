"use server";

import { revalidatePath } from "next/cache";
import { DateTime } from "luxon";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/actions/leads";
import { AUTO_STOP_STATUSES, type LeadStatus } from "@/lib/constants";
import {
  computeScheduledTimestamps,
  resolveSenderForLead,
  type OutreachChannel,
  type SenderAccount,
} from "@/lib/scheduler";
import { renderMessageTemplate } from "@/lib/templates";
import type { Tables, TablesInsert } from "@/types/database";

export type BulkQueueInput = {
  leadIds: string[];
  channel: OutreachChannel;
  routingMode: "auto" | "manual";
  manualSenderId?: string | null;
  fallbackSenderId?: string | null;
  messageTemplate: string;
  minGapMinutes?: number;
  maxGapMinutes?: number;
  skipWeekends?: boolean;
};

export type BulkQueueReport = {
  queued: number;
  skippedAutoStop: number;
  skippedMissingContact: number;
  skippedAlreadyQueued: number;
  skippedNoSender: number;
  perSender: Array<{
    senderId: string;
    label: string;
    colorHex: string;
    count: number;
  }>;
};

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

export async function bulkQueueLeads(
  input: BulkQueueInput
): Promise<ActionResult<BulkQueueReport>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const uniqueLeadIds = Array.from(
    new Set(input.leadIds.map((id) => id.trim()).filter(Boolean))
  );

  if (uniqueLeadIds.length === 0) {
    return { ok: false, error: "No leads selected." };
  }

  if (input.channel !== "whatsapp" && input.channel !== "linkedin") {
    return { ok: false, error: "Invalid outreach channel." };
  }

  const template = input.messageTemplate.trim();
  if (!template) {
    return { ok: false, error: "Message template cannot be empty." };
  }

  const minGapMinutes = Math.max(1, Math.floor(input.minGapMinutes ?? 8));
  const maxGapMinutes = Math.max(
    minGapMinutes,
    Math.floor(input.maxGapMinutes ?? 22)
  );
  const skipWeekends = Boolean(input.skipWeekends);

  const lookbackIso = DateTime.utc().minus({ days: 2 }).toISO()!;

  const [leadsRes, sendersRes, existingLeadTasksRes, existingSenderTasksRes] =
    await Promise.all([
      supabase
        .from("leads")
        .select("*")
        .eq("owner_id", user.id)
        .in("id", uniqueLeadIds),
      supabase
        .from("sender_accounts")
        .select("*")
        .eq("owner_id", user.id)
        .eq("channel", input.channel)
        .eq("is_active", true),
      supabase
        .from("outreach_tasks")
        .select("lead_id")
        .eq("owner_id", user.id)
        .eq("channel", input.channel)
        .in("status", ["queued", "notified"])
        .in("lead_id", uniqueLeadIds),
      supabase
        .from("outreach_tasks")
        .select("sender_account_id, scheduled_for, sent_at, status")
        .eq("owner_id", user.id)
        .eq("channel", input.channel)
        .in("status", ["queued", "notified", "sent"])
        .gte("scheduled_for", lookbackIso),
    ]);

  if (leadsRes.error) return { ok: false, error: leadsRes.error.message };
  if (sendersRes.error) return { ok: false, error: sendersRes.error.message };
  if (existingLeadTasksRes.error) {
    return { ok: false, error: existingLeadTasksRes.error.message };
  }
  if (existingSenderTasksRes.error) {
    return { ok: false, error: existingSenderTasksRes.error.message };
  }

  const leads = leadsRes.data ?? [];
  const activeSenders = sendersRes.data ?? [];
  const alreadyQueuedLeadIds = new Set(
    (existingLeadTasksRes.data ?? []).map((t) => t.lead_id)
  );

  // Build existing scheduled/sent ISO timestamps per sender for daily cap math.
  const existingDatesBySender = new Map<string, string[]>();
  for (const task of existingSenderTasksRes.data ?? []) {
    const iso =
      task.status === "sent" && task.sent_at
        ? task.sent_at
        : task.scheduled_for;
    const list = existingDatesBySender.get(task.sender_account_id) ?? [];
    list.push(iso);
    existingDatesBySender.set(task.sender_account_id, list);
  }

  const fallbackSender =
    input.fallbackSenderId && input.fallbackSenderId !== "none"
      ? (activeSenders.find((s) => s.id === input.fallbackSenderId) ?? null)
      : null;

  let skippedAutoStop = 0;
  let skippedMissingContact = 0;
  let skippedAlreadyQueued = 0;
  let skippedNoSender = 0;

  const groupedBySender = new Map<
    string,
    { sender: SenderAccount; leads: Tables<"leads">[] }
  >();

  for (const lead of leads) {
    if (AUTO_STOP_STATUSES.has(lead.global_status as LeadStatus)) {
      skippedAutoStop += 1;
      continue;
    }

    if (input.channel === "whatsapp" && !lead.phone_e164?.trim()) {
      skippedMissingContact += 1;
      continue;
    }
    if (input.channel === "linkedin" && !lead.linkedin_url?.trim()) {
      skippedMissingContact += 1;
      continue;
    }

    if (alreadyQueuedLeadIds.has(lead.id)) {
      skippedAlreadyQueued += 1;
      continue;
    }

    let resolved: SenderAccount | null = resolveSenderForLead(
      lead,
      activeSenders,
      input.channel,
      input.routingMode === "manual" ? input.manualSenderId : null
    );

    if (!resolved && input.routingMode === "auto" && fallbackSender) {
      resolved = fallbackSender;
    }

    if (!resolved || resolved.daily_limit <= 0) {
      skippedNoSender += 1;
      continue;
    }

    const bucket = groupedBySender.get(resolved.id) ?? {
      sender: resolved,
      leads: [],
    };
    bucket.leads.push(lead);
    groupedBySender.set(resolved.id, bucket);
  }

  const tasksToInsert: TablesInsert<"outreach_tasks">[] = [];
  const leadIdsToMarkInProgress: string[] = [];
  const perSender: BulkQueueReport["perSender"] = [];
  const nowIso = new Date().toISOString();

  for (const { sender, leads: bucketLeads } of groupedBySender.values()) {
    const timestamps = computeScheduledTimestamps({
      count: bucketLeads.length,
      sender,
      existingScheduledIsoDates: existingDatesBySender.get(sender.id) ?? [],
      minGapMinutes,
      maxGapMinutes,
      skipWeekends,
      nowIso,
    });

    let placedCount = 0;
    for (let i = 0; i < bucketLeads.length; i++) {
      const scheduledFor = timestamps[i];
      if (!scheduledFor) {
        skippedNoSender += 1;
        continue;
      }

      const lead = bucketLeads[i];
      tasksToInsert.push({
        owner_id: user.id,
        lead_id: lead.id,
        sender_account_id: sender.id,
        channel: input.channel,
        message_body: renderMessageTemplate(template, lead),
        scheduled_for: scheduledFor,
        status: "queued",
      });

      if (lead.global_status === "new") {
        leadIdsToMarkInProgress.push(lead.id);
      }
      placedCount += 1;
    }

    if (placedCount > 0) {
      perSender.push({
        senderId: sender.id,
        label: sender.label,
        colorHex: sender.color_hex,
        count: placedCount,
      });
    }
  }

  // Insert tasks in chunks of 100
  const chunkSize = 100;
  for (let i = 0; i < tasksToInsert.length; i += chunkSize) {
    const chunk = tasksToInsert.slice(i, i + chunkSize);
    const { error } = await supabase.from("outreach_tasks").insert(chunk);
    if (error) {
      return { ok: false, error: error.message };
    }
  }

  // Update affected 'new' leads to 'in_progress'
  if (leadIdsToMarkInProgress.length > 0) {
    for (let i = 0; i < leadIdsToMarkInProgress.length; i += chunkSize) {
      const idsChunk = leadIdsToMarkInProgress.slice(i, i + chunkSize);
      const { error } = await supabase
        .from("leads")
        .update({ global_status: "in_progress" })
        .eq("owner_id", user.id)
        .eq("global_status", "new")
        .in("id", idsChunk);
      if (error) {
        return { ok: false, error: error.message };
      }
    }
  }

  revalidatePath("/");
  revalidatePath("/leads");
  revalidatePath("/queue");
  if (uniqueLeadIds.length === 1) {
    revalidatePath(`/leads/${uniqueLeadIds[0]}`);
  }

  return {
    ok: true,
    data: {
      queued: tasksToInsert.length,
      skippedAutoStop,
      skippedMissingContact,
      skippedAlreadyQueued,
      skippedNoSender,
      perSender,
    },
  };
}

export async function updateTaskMessage(
  taskId: string,
  messageBody: string
): Promise<ActionResult> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const trimmed = messageBody.trim();
  if (!trimmed) {
    return { ok: false, error: "Message body cannot be empty." };
  }

  const { error } = await supabase
    .from("outreach_tasks")
    .update({ message_body: trimmed })
    .eq("id", taskId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/queue");
  return { ok: true, data: undefined };
}

export async function snoozeTask(
  taskId: string,
  hours = 2
): Promise<ActionResult<{ scheduledFor: string }>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const { data: task, error: fetchError } = await supabase
    .from("outreach_tasks")
    .select("id, scheduled_for, status")
    .eq("id", taskId)
    .eq("owner_id", user.id)
    .single();

  if (fetchError || !task) {
    return { ok: false, error: "Task not found." };
  }

  if (task.status !== "queued" && task.status !== "notified") {
    return { ok: false, error: "Only queued or notified tasks can be snoozed." };
  }

  const safeHours = Math.max(0.5, Math.min(168, Number(hours) || 2));
  const currentScheduled = DateTime.fromISO(task.scheduled_for, { zone: "utc" });
  const now = DateTime.utc();
  const base =
    currentScheduled.isValid && currentScheduled > now ? currentScheduled : now;
  const nextIso = base.plus({ hours: safeHours }).toISO();

  if (!nextIso) {
    return { ok: false, error: "Failed to compute next scheduled time." };
  }

  const { error: updateError } = await supabase
    .from("outreach_tasks")
    .update({
      scheduled_for: nextIso,
      status: "queued",
    })
    .eq("id", taskId)
    .eq("owner_id", user.id);

  if (updateError) {
    return { ok: false, error: updateError.message };
  }

  revalidatePath("/");
  revalidatePath("/queue");
  return { ok: true, data: { scheduledFor: nextIso } };
}

export async function cancelTask(taskId: string): Promise<ActionResult> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const { error } = await supabase
    .from("outreach_tasks")
    .update({ status: "cancelled" })
    .eq("id", taskId)
    .eq("owner_id", user.id)
    .in("status", ["queued", "notified"]);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/queue");
  return { ok: true, data: undefined };
}

export async function cancelAllQueuedForSender(
  senderAccountId: string
): Promise<ActionResult<{ cancelled: number }>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  let query = supabase
    .from("outreach_tasks")
    .update({ status: "cancelled" })
    .eq("owner_id", user.id)
    .in("status", ["queued", "notified"]);

  if (senderAccountId && senderAccountId !== "all") {
    query = query.eq("sender_account_id", senderAccountId);
  }

  const { data, error } = await query.select("id");

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/queue");
  return { ok: true, data: { cancelled: data?.length ?? 0 } };
}

export async function toggleSenderActive(
  senderAccountId: string,
  isActive: boolean
): Promise<ActionResult> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const { error } = await supabase
    .from("sender_accounts")
    .update({ is_active: Boolean(isActive) })
    .eq("id", senderAccountId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/queue");
  revalidatePath("/settings");
  return { ok: true, data: undefined };
}
