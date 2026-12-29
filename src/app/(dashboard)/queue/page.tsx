import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getLocalDayKey, getTodayKeyInZone } from "@/lib/scheduler";
import { PageHeader } from "@/components/hamsa/page-header";
import {
  QueueClient,
  type QueueTaskRow,
  type SenderUsageSummary,
} from "@/components/hamsa/queue-client";

export default async function QueuePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: senders, error: sendersError }, { data: tasks, error: tasksError }] =
    await Promise.all([
      supabase
        .from("sender_accounts")
        .select("*")
        .eq("owner_id", user.id)
        .order("channel", { ascending: false })
        .order("label", { ascending: true }),
      supabase
        .from("outreach_tasks")
        .select(
          "*, leads(id, full_name, company, phone_e164), sender_accounts(id, label, color_hex, timezone, channel)"
        )
        .eq("owner_id", user.id)
        .order("scheduled_for", { ascending: true })
        .limit(500),
    ]);

  if (sendersError) throw new Error(sendersError.message);
  if (tasksError) throw new Error(tasksError.message);

  const nowIso = new Date().toISOString();
  const senderSummaries: SenderUsageSummary[] = (senders ?? []).map((sender) => {
    const todayKey = getTodayKeyInZone(sender.timezone, nowIso);
    let queuedToday = 0;
    let sentToday = 0;

    for (const task of tasks ?? []) {
      if (task.sender_account_id !== sender.id) continue;
      if (task.status === "queued" || task.status === "notified") {
        if (getLocalDayKey(task.scheduled_for, sender.timezone) === todayKey) {
          queuedToday += 1;
        }
      } else if (task.status === "sent") {
        const refIso = task.sent_at ?? task.scheduled_for;
        if (getLocalDayKey(refIso, sender.timezone) === todayKey) {
          sentToday += 1;
        }
      }
    }

    return {
      ...sender,
      queuedToday,
      sentToday,
      usedToday: queuedToday + sentToday,
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Queue"
        description="Manage staggered outreach tasks and daily sender caps across timezones."
      />
      <QueueClient
        tasks={(tasks ?? []) as QueueTaskRow[]}
        senders={senderSummaries}
      />
    </div>
  );
}
