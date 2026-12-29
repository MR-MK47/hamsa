import Link from "next/link";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ClockIcon,
  UsersIcon,
  ZapIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getLocalDayKey, getTodayKeyInZone } from "@/lib/scheduler";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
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

  const [
    totalLeadsResult,
    recentTasksResult,
    senderAccountsResult,
    readyTasksResult,
  ] = await Promise.all([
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
    supabase
      .from("outreach_tasks")
      .select(
        "id, channel, status, scheduled_for, message_body, leads(full_name, company), sender_accounts(label, color_hex, timezone)"
      )
      .or(`status.eq.notified,and(status.eq.queued,scheduled_for.lte.${nowIso})`)
      .order("scheduled_for", { ascending: true })
      .limit(5),
  ]);

  if (totalLeadsResult.error) throw totalLeadsResult.error;
  if (recentTasksResult.error) throw recentTasksResult.error;
  if (senderAccountsResult.error) throw senderAccountsResult.error;
  if (readyTasksResult.error) throw readyTasksResult.error;

  const totalLeads = totalLeadsResult.count ?? 0;
  const senderAccounts = senderAccountsResult.data ?? [];
  const recentTasks = recentTasksResult.data ?? [];
  const readyTasks = readyTasksResult.data ?? [];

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

      <section aria-label="Ready to send" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ZapIcon className="size-4 text-amber-500" />
            <h2 className="text-lg font-semibold tracking-tight">
              Ready to Send
            </h2>
            {readyTasks.length > 0 && (
              <Badge variant="secondary" className="tabular-nums">
                {readyTasks.length}
              </Badge>
            )}
          </div>
          <Link
            href="/queue"
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            View queue
          </Link>
        </div>

        {readyTasks.length === 0 ? (
          <Card>
            <CardContent className="flex items-center justify-between gap-4 py-4">
              <p className="text-sm text-muted-foreground">
                You&apos;re all caught up — no tasks due right now.
              </p>
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href="/leads" />}
              >
                Queue leads
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-2">
            {readyTasks.map((task) => {
              const lead = Array.isArray(task.leads)
                ? task.leads[0]
                : task.leads;
              const sender = Array.isArray(task.sender_accounts)
                ? task.sender_accounts[0]
                : task.sender_accounts;
              const senderZone = sender?.timezone || "UTC";
              const formattedTime = DateTime.fromISO(task.scheduled_for, {
                zone: "utc",
              })
                .setZone(senderZone)
                .toFormat("MMM d · HH:mm ZZZZ");

              return (
                <Link
                  key={task.id}
                  href={`/task/${task.id}`}
                  className="group block rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-accent/50"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {sender && (
                          <span
                            className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white"
                            style={{ backgroundColor: sender.color_hex }}
                          >
                            {sender.label}
                          </span>
                        )}
                        <span className="truncate text-sm font-medium">
                          {lead?.full_name ?? "Unknown Lead"}
                        </span>
                        {lead?.company && (
                          <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                            {lead.company}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {task.message_body}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden text-[11px] text-muted-foreground sm:inline">
                        {formattedTime}
                      </span>
                      <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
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
