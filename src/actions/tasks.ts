"use server";

import { revalidatePath } from "next/cache";
import { DateTime } from "luxon";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/actions/leads";
import { computeScheduledTimestamps } from "@/lib/scheduler";
import type { Tables } from "@/types/database";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      supabase: null,
      user: null,
      error: "Unauthorized. Please sign in.",
    };
  }

  return { supabase, user, error: null };
}

/**
 * Finds the next ready task ID: prioritizes `notified`, then due `queued` (scheduled_for <= now).
 */
async function findNextReadyTaskId(
  supabase: SupabaseServerClient,
  ownerId: string,
  excludeTaskId: string
): Promise<string | null> {
  const nowIso = new Date().toISOString();

  const { data: notified } = await supabase
    .from("outreach_tasks")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("status", "notified")
    .neq("id", excludeTaskId)
    .order("scheduled_for", { ascending: true })
    .limit(1);

  if (notified && notified.length > 0) {
    return notified[0].id;
  }

  const { data: dueQueued } = await supabase
    .from("outreach_tasks")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("status", "queued")
    .neq("id", excludeTaskId)
    .lte("scheduled_for", nowIso)
    .order("scheduled_for", { ascending: true })
    .limit(1);

  if (dueQueued && dueQueued.length > 0) {
    return dueQueued[0].id;
  }

  return null;
}

export async function markTaskSent(input: {
  taskId: string;
  finalMessageBody: string;
  scheduleFollowUpDays?: number | null;
  followUpMessage?: string | null;
}): Promise<
  ActionResult<{
    nextTaskId: string | null;
    followUpScheduledFor: string | null;
  }>
> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const finalMessageBody = input.finalMessageBody.trim();
  if (!finalMessageBody) {
    return { ok: false, error: "Message body cannot be empty." };
  }

  const { data: task, error: taskError } = await supabase
    .from("outreach_tasks")
    .select("*, sender_accounts(*)")
    .eq("id", input.taskId)
    .eq("owner_id", user.id)
    .single();

  if (taskError || !task) {
    return { ok: false, error: "Task not found." };
  }

  if (task.status !== "queued" && task.status !== "notified") {
    return {
      ok: false,
      error: `Task is already marked as "${task.status}".`,
    };
  }

  const sentAtIso = new Date().toISOString();

  const { error: updateTaskError } = await supabase
    .from("outreach_tasks")
    .update({
      status: "sent",
      sent_at: sentAtIso,
      message_body: finalMessageBody,
    })
    .eq("id", task.id)
    .eq("owner_id", user.id)
    .in("status", ["queued", "notified"]);

  if (updateTaskError) {
    return { ok: false, error: updateTaskError.message };
  }

  // Promote lead from 'new' -> 'in_progress' (never overwrite replied/booked/dnc).
  const { error: leadUpdateError } = await supabase
    .from("leads")
    .update({ global_status: "in_progress" })
    .eq("id", task.lead_id)
    .eq("owner_id", user.id)
    .eq("global_status", "new");

  if (leadUpdateError) {
    return { ok: false, error: leadUpdateError.message };
  }

  // Log sent activity
  const eventType = task.channel === "whatsapp" ? "wa_sent" : "li_sent";
  const { error: logError } = await supabase.from("activity_logs").insert({
    owner_id: user.id,
    lead_id: task.lead_id,
    channel: task.channel,
    event_type: eventType,
    payload_text: finalMessageBody,
  });

  if (logError) {
    return { ok: false, error: logError.message };
  }

  // Optional follow-up scheduling
  let followUpScheduledFor: string | null = null;
  const followUpDays =
    typeof input.scheduleFollowUpDays === "number" &&
    Number.isFinite(input.scheduleFollowUpDays) &&
    input.scheduleFollowUpDays >= 1
      ? Math.floor(input.scheduleFollowUpDays)
      : null;
  const followUpMessage = input.followUpMessage?.trim() ?? "";
  const sender = task.sender_accounts as Tables<"sender_accounts"> | null;

  if (followUpDays && followUpMessage && sender) {
    const targetDayStartUtc = DateTime.now()
      .setZone(sender.timezone || "UTC")
      .plus({ days: followUpDays })
      .startOf("day")
      .toUTC()
      .toISO();

    if (targetDayStartUtc) {
      const lookbackUtc = DateTime.fromISO(targetDayStartUtc, { zone: "utc" })
        .minus({ days: 1 })
        .toISO()!;

      const { data: existingTasks } = await supabase
        .from("outreach_tasks")
        .select("scheduled_for, sent_at, status")
        .eq("owner_id", user.id)
        .eq("sender_account_id", sender.id)
        .in("status", ["queued", "notified", "sent"])
        .gte("scheduled_for", lookbackUtc);

      const existingIsoDates = (existingTasks ?? []).map((row) =>
        row.status === "sent" && row.sent_at ? row.sent_at : row.scheduled_for
      );

      const [nextSlot] = computeScheduledTimestamps({
        count: 1,
        sender,
        existingScheduledIsoDates: existingIsoDates,
        minGapMinutes: 8,
        maxGapMinutes: 22,
        skipWeekends: false,
        nowIso: targetDayStartUtc,
      });

      if (nextSlot) {
        const { error: followUpError } = await supabase
          .from("outreach_tasks")
          .insert({
            owner_id: user.id,
            lead_id: task.lead_id,
            sender_account_id: sender.id,
            channel: task.channel,
            message_body: followUpMessage,
            scheduled_for: nextSlot,
            status: "queued",
          });

        if (!followUpError) {
          followUpScheduledFor = nextSlot;
        }
      }
    }
  }

  const nextTaskId = await findNextReadyTaskId(supabase, user.id, task.id);

  revalidatePath("/");
  revalidatePath("/queue");
  revalidatePath("/leads");
  revalidatePath(`/leads/${task.lead_id}`);
  revalidatePath(`/task/${task.id}`);

  return {
    ok: true,
    data: { nextTaskId, followUpScheduledFor },
  };
}

export async function markTaskReplied(input: {
  taskId: string;
  note?: string | null;
}): Promise<
  ActionResult<{
    cancelledCount: number;
    nextTaskId: string | null;
  }>
> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const { data: task, error: taskError } = await supabase
    .from("outreach_tasks")
    .select("id, lead_id, channel, status")
    .eq("id", input.taskId)
    .eq("owner_id", user.id)
    .single();

  if (taskError || !task) {
    return { ok: false, error: "Task not found." };
  }

  const nowIso = new Date().toISOString();

  // Mark current task sent if still queued/notified
  if (task.status === "queued" || task.status === "notified") {
    const { error: updateTaskError } = await supabase
      .from("outreach_tasks")
      .update({ status: "sent", sent_at: nowIso })
      .eq("id", task.id)
      .eq("owner_id", user.id);

    if (updateTaskError) {
      return { ok: false, error: updateTaskError.message };
    }
  }

  // Set lead global_status = 'replied'
  const { error: leadError } = await supabase
    .from("leads")
    .update({ global_status: "replied" })
    .eq("id", task.lead_id)
    .eq("owner_id", user.id);

  if (leadError) {
    return { ok: false, error: leadError.message };
  }

  // Global Auto-Stop: cancel ALL remaining queued/notified tasks across ALL channels
  const { data: cancelledRows, error: cancelError } = await supabase
    .from("outreach_tasks")
    .update({ status: "cancelled" })
    .eq("owner_id", user.id)
    .eq("lead_id", task.lead_id)
    .neq("id", task.id)
    .in("status", ["queued", "notified"])
    .select("id");

  if (cancelError) {
    return { ok: false, error: cancelError.message };
  }

  const cancelledCount = cancelledRows?.length ?? 0;
  const trimmedNote = input.note?.trim();
  const payloadText = trimmedNote
    ? `${trimmedNote}${cancelledCount > 0 ? ` (Auto-stopped ${cancelledCount} remaining task${cancelledCount === 1 ? "" : "s"}.)` : ""}`
    : cancelledCount > 0
      ? `Lead replied. Auto-stopped ${cancelledCount} remaining task${cancelledCount === 1 ? "" : "s"}.`
      : "Lead replied.";

  const eventType = task.channel === "whatsapp" ? "wa_replied" : "li_replied";
  const { error: logError } = await supabase.from("activity_logs").insert({
    owner_id: user.id,
    lead_id: task.lead_id,
    channel: task.channel,
    event_type: eventType,
    payload_text: payloadText,
  });

  if (logError) {
    return { ok: false, error: logError.message };
  }

  const nextTaskId = await findNextReadyTaskId(supabase, user.id, task.id);

  revalidatePath("/");
  revalidatePath("/queue");
  revalidatePath("/leads");
  revalidatePath(`/leads/${task.lead_id}`);
  revalidatePath(`/task/${task.id}`);

  return {
    ok: true,
    data: { cancelledCount, nextTaskId },
  };
}

export async function snoozeTaskFromMobile(input: {
  taskId: string;
  hours?: number;
}): Promise<
  ActionResult<{
    scheduledFor: string;
    nextTaskId: string | null;
  }>
> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const { data: task, error: taskError } = await supabase
    .from("outreach_tasks")
    .select("id, lead_id, status")
    .eq("id", input.taskId)
    .eq("owner_id", user.id)
    .single();

  if (taskError || !task) {
    return { ok: false, error: "Task not found." };
  }

  if (task.status !== "queued" && task.status !== "notified") {
    return {
      ok: false,
      error: "Only queued or notified tasks can be snoozed.",
    };
  }

  const safeHours = Math.max(0.5, Math.min(168, Number(input.hours) || 2));
  const nextIso = DateTime.utc().plus({ hours: safeHours }).toISO();

  if (!nextIso) {
    return { ok: false, error: "Failed to calculate snoozed time." };
  }

  const { error: updateError } = await supabase
    .from("outreach_tasks")
    .update({
      scheduled_for: nextIso,
      status: "queued",
    })
    .eq("id", task.id)
    .eq("owner_id", user.id);

  if (updateError) {
    return { ok: false, error: updateError.message };
  }

  const nextTaskId = await findNextReadyTaskId(supabase, user.id, task.id);

  revalidatePath("/");
  revalidatePath("/queue");
  revalidatePath(`/leads/${task.lead_id}`);
  revalidatePath(`/task/${task.id}`);

  return {
    ok: true,
    data: { scheduledFor: nextIso, nextTaskId },
  };
}

export async function skipTaskFromMobile(input: {
  taskId: string;
  reason: "skipped" | "no_whatsapp";
}): Promise<
  ActionResult<{
    nextTaskId: string | null;
    cancelledOtherCount: number;
  }>
> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const { data: task, error: taskError } = await supabase
    .from("outreach_tasks")
    .select("id, lead_id, channel, status")
    .eq("id", input.taskId)
    .eq("owner_id", user.id)
    .single();

  if (taskError || !task) {
    return { ok: false, error: "Task not found." };
  }

  if (task.status !== "queued" && task.status !== "notified") {
    return {
      ok: false,
      error: "Only queued or notified tasks can be skipped.",
    };
  }

  let cancelledOtherCount = 0;

  if (input.reason === "no_whatsapp") {
    const { error: updateError } = await supabase
      .from("outreach_tasks")
      .update({ status: "failed" })
      .eq("id", task.id)
      .eq("owner_id", user.id);

    if (updateError) {
      return { ok: false, error: updateError.message };
    }

    // Cancel any other queued/notified WhatsApp tasks for this lead (leave LinkedIn/Email untouched).
    const { data: cancelledRows, error: cancelError } = await supabase
      .from("outreach_tasks")
      .update({ status: "cancelled" })
      .eq("owner_id", user.id)
      .eq("lead_id", task.lead_id)
      .eq("channel", "whatsapp")
      .neq("id", task.id)
      .in("status", ["queued", "notified"])
      .select("id");

    if (cancelError) {
      return { ok: false, error: cancelError.message };
    }

    cancelledOtherCount = cancelledRows?.length ?? 0;

    const { error: logError } = await supabase.from("activity_logs").insert({
      owner_id: user.id,
      lead_id: task.lead_id,
      channel: "whatsapp",
      event_type: "wa_not_on_whatsapp",
      payload_text:
        cancelledOtherCount > 0
          ? `Number not on WhatsApp. Cancelled ${cancelledOtherCount} other queued WhatsApp task${cancelledOtherCount === 1 ? "" : "s"}.`
          : "Number not on WhatsApp.",
    });

    if (logError) {
      return { ok: false, error: logError.message };
    }
  } else {
    const { error: updateError } = await supabase
      .from("outreach_tasks")
      .update({ status: "skipped" })
      .eq("id", task.id)
      .eq("owner_id", user.id);

    if (updateError) {
      return { ok: false, error: updateError.message };
    }

    const { error: logError } = await supabase.from("activity_logs").insert({
      owner_id: user.id,
      lead_id: task.lead_id,
      channel: task.channel,
      event_type: "task_skipped",
      payload_text: "Task skipped from mobile execution screen.",
    });

    if (logError) {
      return { ok: false, error: logError.message };
    }
  }

  const nextTaskId = await findNextReadyTaskId(supabase, user.id, task.id);

  revalidatePath("/");
  revalidatePath("/queue");
  revalidatePath("/leads");
  revalidatePath(`/leads/${task.lead_id}`);
  revalidatePath(`/task/${task.id}`);

  return {
    ok: true,
    data: { nextTaskId, cancelledOtherCount },
  };
}
