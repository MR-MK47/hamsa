"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { sendTelegramTestMessage } from "@/lib/telegram";
import type { ActionResult } from "@/actions/leads";
import type { Tables } from "@/types/database";

export type SenderAccountUpdateInput = {
  daily_limit: number;
  timezone: string;
  window_start_hour: number;
  window_end_hour: number;
  android_package: string | null;
  is_active: boolean;
};

export type FullBackupPayload = {
  exported_at: string;
  version: 1;
  tables: {
    leads: Tables<"leads">[];
    sender_accounts: Tables<"sender_accounts">[];
    message_templates: Tables<"message_templates">[];
    outreach_tasks: Tables<"outreach_tasks">[];
    activity_logs: Tables<"activity_logs">[];
  };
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

export async function updateSenderAccount(
  accountId: string,
  input: SenderAccountUpdateInput
): Promise<ActionResult<Tables<"sender_accounts">>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const dailyLimit = Math.floor(Number(input.daily_limit));
  const startHour = Math.floor(Number(input.window_start_hour));
  const endHour = Math.floor(Number(input.window_end_hour));
  const timezone = input.timezone.trim();

  if (!Number.isFinite(dailyLimit) || dailyLimit < 0 || dailyLimit > 500) {
    return { ok: false, error: "Daily limit must be between 0 and 500." };
  }
  if (!timezone) {
    return { ok: false, error: "Timezone is required." };
  }
  if (
    !Number.isFinite(startHour) ||
    startHour < 0 ||
    startHour > 23 ||
    !Number.isFinite(endHour) ||
    endHour < 1 ||
    endHour > 24
  ) {
    return {
      ok: false,
      error: "Window hours must be valid 24-hour values (0–23 start, 1–24 end).",
    };
  }
  if (startHour >= endHour) {
    return {
      ok: false,
      error: "Window start hour must be earlier than end hour.",
    };
  }

  const androidPackage =
    input.android_package && input.android_package !== "none"
      ? input.android_package.trim() || null
      : null;

  const { data, error } = await supabase
    .from("sender_accounts")
    .update({
      daily_limit: dailyLimit,
      timezone,
      window_start_hour: startHour,
      window_end_hour: endHour,
      android_package: androidPackage,
      is_active: Boolean(input.is_active),
    })
    .eq("id", accountId)
    .eq("owner_id", user.id)
    .select("*")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/settings");
  return { ok: true, data };
}

async function fetchAllPaginated<T>(
  label: string,
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data, error } = await fetchPage(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Failed exporting ${label}: ${error.message}`);
    }

    if (data && data.length > 0) {
      rows.push(...data);
    }

    if (!data || data.length < pageSize) break;
    offset += pageSize;
  }

  return rows;
}

export async function exportFullBackup(): Promise<
  ActionResult<FullBackupPayload>
> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  try {
    const [
      leads,
      senderAccounts,
      messageTemplates,
      outreachTasks,
      activityLogs,
    ] = await Promise.all([
      fetchAllPaginated("leads", (from, to) =>
        supabase
          .from("leads")
          .select("*")
          .eq("owner_id", user.id)
          .order("created_at", { ascending: true })
          .range(from, to)
      ),
      fetchAllPaginated("sender_accounts", (from, to) =>
        supabase
          .from("sender_accounts")
          .select("*")
          .eq("owner_id", user.id)
          .order("created_at", { ascending: true })
          .range(from, to)
      ),
      fetchAllPaginated("message_templates", (from, to) =>
        supabase
          .from("message_templates")
          .select("*")
          .eq("owner_id", user.id)
          .order("created_at", { ascending: true })
          .range(from, to)
      ),
      fetchAllPaginated("outreach_tasks", (from, to) =>
        supabase
          .from("outreach_tasks")
          .select("*")
          .eq("owner_id", user.id)
          .order("created_at", { ascending: true })
          .range(from, to)
      ),
      fetchAllPaginated("activity_logs", (from, to) =>
        supabase
          .from("activity_logs")
          .select("*")
          .eq("owner_id", user.id)
          .order("created_at", { ascending: true })
          .range(from, to)
      ),
    ]);

    return {
      ok: true,
      data: {
        exported_at: new Date().toISOString(),
        version: 1,
        tables: {
          leads,
          sender_accounts: senderAccounts,
          message_templates: messageTemplates,
          outreach_tasks: outreachTasks,
          activity_logs: activityLogs,
        },
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to export backup.",
    };
  }
}

export async function exportLeadsForCsv(): Promise<
  ActionResult<Tables<"leads">[]>
> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  try {
    const leads = await fetchAllPaginated("leads", (from, to) =>
      supabase
        .from("leads")
        .select("*")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: true })
        .range(from, to)
    );
    return { ok: true, data: leads };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to export leads.",
    };
  }
}

export async function sendTestTelegramAlert(): Promise<
  ActionResult<{ messageId: number | null }>
> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  let appUrl = envUrl ? envUrl.replace(/\/+$/, "") : "";

  if (!appUrl) {
    const reqHeaders = await headers();
    const host =
      reqHeaders.get("x-forwarded-host") ?? reqHeaders.get("host") ?? "";
    const proto =
      reqHeaders.get("x-forwarded-proto") ??
      (host.startsWith("localhost") || host.startsWith("127.0.0.1")
        ? "http"
        : "https");
    appUrl = host ? `${proto}://${host}` : "http://localhost:3000";
  }

  try {
    const result = await sendTelegramTestMessage(appUrl);
    return { ok: true, data: { messageId: result.messageId } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to send Telegram test alert.",
    };
  }
}
