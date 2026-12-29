import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import {
  CheckCircle2Icon,
  ClockIcon,
  UsersIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getLocalDayKey, getTodayKeyInZone } from "@/lib/scheduler";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/hamsa/page-header";
import { SenderAccountCard } from "@/components/hamsa/sender-account-card";

export default async function OverviewPage() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();

  if (!claimsData?.claims) {
    redirect("/login");
  }

  const nowIso = new Date().toISOString();
  const lookbackIso = DateTime.utc().minus({ days: 2 }).toISO()!;
  const lookaheadIso = DateTime.utc().plus({ days: 2 }).toISO()!;

  const [totalLeadsResult, recentTasksResult, senderAccountsResult] =
    await Promise.all([
      supabase.from("leads").select("*", { count: "exact", head: true }),
      supabase
        .from("outreach_tasks")
        .select("sender_account_id, status, scheduled_for, sent_at")
        .in("status", ["queued", "notified", "sent"])
        .or(
          `and(scheduled_for.gte.${lookbackIso},scheduled_for.lte.${lookaheadIso}),and(sent_at.gte.${lookbackIso},sent_at.lte.${lookaheadIso})`
        ),
      supabase
        .from("sender_accounts")
        .select("*")
        .order("channel", { ascending: false })
        .order("label", { ascending: true }),
    ]);

  if (totalLeadsResult.error) throw totalLeadsResult.error;
  if (recentTasksResult.error) throw recentTasksResult.error;
  if (senderAccountsResult.error) throw senderAccountsResult.error;

  const totalLeads = totalLeadsResult.count ?? 0;
  const senderAccounts = senderAccountsResult.data ?? [];
  const recentTasks = recentTasksResult.data ?? [];

  const countsBySender = new Map<
    string,
    { queuedToday: number; sentToday: number }
  >();

  let totalQueuedToday = 0;
  let totalSentToday = 0;

  for (const account of senderAccounts) {
    const todayKey = getTodayKeyInZone(account.timezone, nowIso);
    let queuedToday = 0;
    let sentToday = 0;

    for (const task of recentTasks) {
      if (task.sender_account_id !== account.id) continue;
      if (task.status === "queued" || task.status === "notified") {
        if (getLocalDayKey(task.scheduled_for, account.timezone) === todayKey) {
          queuedToday += 1;
        }
      } else if (task.status === "sent") {
        const refIso = task.sent_at ?? task.scheduled_for;
        if (getLocalDayKey(refIso, account.timezone) === todayKey) {
          sentToday += 1;
        }
      }
    }

    countsBySender.set(account.id, { queuedToday, sentToday });
    totalQueuedToday += queuedToday;
    totalSentToday += sentToday;
  }

  const metrics = [
    {
      label: "Total Leads",
      value: totalLeads,
      description: "Saved across all channels",
      icon: UsersIcon,
    },
    {
      label: "Queued Today",
      value: totalQueuedToday,
      description: "In each sender's local timezone",
      icon: ClockIcon,
    },
    {
      label: "Sent Today",
      value: totalSentToday,
      description: "In each sender's local timezone",
      icon: CheckCircle2Icon,
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Overview"
        description="Live summary of your leads, daily queue, and configured sender accounts."
      />

      <section
        aria-label="Key metrics"
        className="grid gap-4 sm:grid-cols-3"
      >
        {metrics.map((metric) => {
          const Icon = metric.icon;

          return (
            <Card key={metric.label}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardDescription>{metric.label}</CardDescription>
                  <Icon className="size-4 text-muted-foreground" />
                </div>
                <CardTitle className="text-3xl font-semibold tabular-nums">
                  {metric.value}
                </CardTitle>
                <CardDescription className="text-xs">
                  {metric.description}
                </CardDescription>
              </CardHeader>
            </Card>
          );
        })}
      </section>

      <section aria-label="Sender accounts" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">
            Sender Accounts
          </h2>
          <span className="text-xs text-muted-foreground">
            {senderAccounts.length} configured
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {senderAccounts.map((account) => {
            const counts = countsBySender.get(account.id);
            return (
              <SenderAccountCard
                key={account.id}
                account={account}
                queuedToday={counts?.queuedToday ?? 0}
                sentToday={counts?.sentToday ?? 0}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
}
