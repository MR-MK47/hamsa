"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DateTime } from "luxon";
import {
  BanIcon,
  ClockIcon,
  ExternalLinkIcon,
  ListChecksIcon,
  Loader2Icon,
  PencilIcon,
  SaveIcon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  cancelAllQueuedForSender,
  cancelTask,
  snoozeTask,
  toggleSenderActive,
  updateTaskMessage,
} from "@/actions/queue";
import type { Tables } from "@/types/database";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export type QueueTaskRow = Tables<"outreach_tasks"> & {
  leads: Pick<Tables<"leads">, "id" | "full_name" | "company" | "phone_e164"> | null;
  sender_accounts: Pick<
    Tables<"sender_accounts">,
    "id" | "label" | "color_hex" | "timezone" | "channel"
  > | null;
};

export type SenderUsageSummary = Tables<"sender_accounts"> & {
  usedToday: number;
  queuedToday: number;
  sentToday: number;
};

type QueueClientProps = {
  tasks: QueueTaskRow[];
  senders: SenderUsageSummary[];
};

function formatInSenderZone(iso: string, zone: string): string {
  const dt = DateTime.fromISO(iso, { zone: "utc" }).setZone(zone || "UTC");
  if (!dt.isValid) return iso;
  return dt.toFormat("ccc, MMM d · HH:mm ZZZZ");
}

const emptySubscribe = () => () => {};

function LocalTimeText({ iso }: { iso: string }) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!isClient) return null;

  const dt = DateTime.fromISO(iso, { zone: "utc" }).toLocal();
  if (!dt.isValid) return null;

  return <span>{dt.toFormat("ccc, MMM d · HH:mm ZZZZ")} (local)</span>;
}

function taskStatusVariant(
  status: string
): "default" | "secondary" | "outline" | "destructive" {
  if (status === "sent") return "default";
  if (status === "cancelled" || status === "failed") return "destructive";
  if (status === "notified") return "secondary";
  return "outline";
}

export function QueueClient({ tasks, senders }: QueueClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [tab, setTab] = useState<string>("upcoming");
  const [senderFilter, setSenderFilter] = useState<string>("all");
  const [editingTask, setEditingTask] = useState<QueueTaskRow | null>(null);
  const [draftMessage, setDraftMessage] = useState<string>("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const senderFilterItems = useMemo(
    () => [
      { label: "All senders", value: "all" },
      ...senders.map((s) => ({ label: s.label, value: s.id })),
    ],
    [senders]
  );

  const filteredTasks = useMemo(() => {
    if (senderFilter === "all") return tasks;
    return tasks.filter((t) => t.sender_account_id === senderFilter);
  }, [tasks, senderFilter]);

  const upcomingTasks = useMemo(
    () =>
      filteredTasks
        .filter((t) => t.status === "queued" || t.status === "notified")
        .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for)),
    [filteredTasks]
  );

  const sentTasks = useMemo(
    () =>
      filteredTasks
        .filter((t) => t.status === "sent")
        .sort((a, b) =>
          (b.sent_at ?? b.scheduled_for).localeCompare(
            a.sent_at ?? a.scheduled_for
          )
        ),
    [filteredTasks]
  );

  const closedTasks = useMemo(
    () =>
      filteredTasks
        .filter(
          (t) =>
            t.status === "skipped" ||
            t.status === "cancelled" ||
            t.status === "failed"
        )
        .sort((a, b) => b.scheduled_for.localeCompare(a.scheduled_for)),
    [filteredTasks]
  );

  const activeFilterSenderLabel =
    senderFilter === "all"
      ? "all senders"
      : (senders.find((s) => s.id === senderFilter)?.label ?? "selected sender");

  function toggleExpand(taskId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  function openEditDialog(task: QueueTaskRow) {
    setEditingTask(task);
    setDraftMessage(task.message_body);
  }

  function handleSaveMessage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingTask) return;

    startTransition(async () => {
      const result = await updateTaskMessage(editingTask.id, draftMessage);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Task message updated.");
      setEditingTask(null);
      router.refresh();
    });
  }

  function handleSnooze(taskId: string) {
    startTransition(async () => {
      const result = await snoozeTask(taskId, 2);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Task snoozed +2h.");
      router.refresh();
    });
  }

  function handleCancel(taskId: string) {
    startTransition(async () => {
      const result = await cancelTask(taskId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Task cancelled.");
      router.refresh();
    });
  }

  function handleCancelAll() {
    startTransition(async () => {
      const result = await cancelAllQueuedForSender(senderFilter);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `Cancelled ${result.data.cancelled} queued task${result.data.cancelled === 1 ? "" : "s"}.`
      );
      router.refresh();
    });
  }

  function handleToggleSender(senderId: string, nextActive: boolean) {
    startTransition(async () => {
      const result = await toggleSenderActive(senderId, nextActive);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(nextActive ? "Sender activated." : "Sender paused.");
      router.refresh();
    });
  }

  function renderTaskList(items: QueueTaskRow[], emptyTitle: string) {
    if (items.length === 0) {
      return (
        <Empty className="border py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ListChecksIcon />
            </EmptyMedia>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
            <EmptyDescription>
              Select leads on the Leads page and click Add to Queue to schedule
              staggered outreach tasks.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              render={<Link href="/leads" />}
              nativeButton={false}
              variant="outline"
            >
              Go to Leads
            </Button>
          </EmptyContent>
        </Empty>
      );
    }

    return (
      <div className="flex flex-col gap-3">
        {items.map((task) => {
          const isUpcoming =
            task.status === "queued" || task.status === "notified";
          const isExpanded = expandedIds.has(task.id);
          const displayIso =
            task.status === "sent" && task.sent_at
              ? task.sent_at
              : task.scheduled_for;
          const senderZone = task.sender_accounts?.timezone ?? "UTC";

          return (
            <Card key={task.id}>
              <CardContent className="flex flex-col gap-3 pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {task.sender_accounts ? (
                        <Badge
                          variant="outline"
                          style={{
                            borderColor: task.sender_accounts.color_hex,
                            color: task.sender_accounts.color_hex,
                          }}
                        >
                          <span
                            className="mr-1.5 inline-block size-2 rounded-full"
                            style={{
                              backgroundColor: task.sender_accounts.color_hex,
                            }}
                          />
                          {task.sender_accounts.label}
                        </Badge>
                      ) : null}
                      <Badge variant={taskStatusVariant(task.status)}>
                        {task.status}
                      </Badge>
                      {task.leads ? (
                        <Link
                          href={`/leads/${task.leads.id}`}
                          className="font-medium hover:underline"
                        >
                          {task.leads.full_name}
                        </Link>
                      ) : (
                        <span className="font-medium">Unknown Lead</span>
                      )}
                      {task.leads?.company ? (
                        <span className="text-sm text-muted-foreground">
                          · {task.leads.company}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <ClockIcon className="size-3.5" />
                        {formatInSenderZone(displayIso, senderZone)}
                      </span>
                      <LocalTimeText iso={displayIso} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEditDialog(task)}
                      disabled={isPending}
                    >
                      <PencilIcon data-icon="inline-start" />
                      Edit
                    </Button>
                    {isUpcoming ? (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleSnooze(task.id)}
                          disabled={isPending}
                        >
                          <ClockIcon data-icon="inline-start" />
                          +2h
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleCancel(task.id)}
                          disabled={isPending}
                        >
                          <XCircleIcon data-icon="inline-start" />
                          Cancel
                        </Button>
                      </>
                    ) : null}
                    <Button
                      render={<Link href={`/task/${task.id}`} />}
                      nativeButton={false}
                      variant="secondary"
                      size="sm"
                    >
                      <ExternalLinkIcon data-icon="inline-start" />
                      Open Task
                    </Button>
                  </div>
                </div>

                <div className="rounded-md border bg-muted/30 p-2.5">
                  <p
                    className={
                      isExpanded
                        ? "whitespace-pre-wrap text-sm"
                        : "line-clamp-2 whitespace-pre-wrap text-sm text-muted-foreground"
                    }
                  >
                    {task.message_body}
                  </p>
                  {task.message_body.length > 140 ||
                  task.message_body.includes("\n") ? (
                    <button
                      type="button"
                      className="mt-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                      onClick={() => toggleExpand(task.id)}
                    >
                      {isExpanded ? "Show less" : "Show full message"}
                    </button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Sender Daily Usage Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {senders.map((sender) => (
          <Card key={sender.id}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: sender.color_hex }}
                    aria-hidden="true"
                  />
                  <CardTitle className="truncate text-sm">
                    {sender.label}
                  </CardTitle>
                </div>
                <Switch
                  size="sm"
                  aria-label={`Toggle ${sender.label} active`}
                  checked={sender.is_active}
                  disabled={isPending}
                  onCheckedChange={(checked) =>
                    handleToggleSender(sender.id, Boolean(checked))
                  }
                />
              </div>
              <div className="flex items-baseline justify-between gap-2 pt-1">
                <span className="text-lg font-semibold tabular-nums">
                  {sender.usedToday} / {sender.daily_limit}
                </span>
                <Badge variant={sender.is_active ? "secondary" : "outline"}>
                  {sender.is_active ? "Active" : "Paused"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {sender.queuedToday} queued · {sender.sentToday} sent today (
                {sender.timezone})
              </p>
            </CardHeader>
          </Card>
        ))}
      </div>

      {/* Controls & Tabs */}
      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <TabsList>
            <TabsTrigger value="upcoming">
              Upcoming ({upcomingTasks.length})
            </TabsTrigger>
            <TabsTrigger value="sent">Sent ({sentTasks.length})</TabsTrigger>
            <TabsTrigger value="closed">
              Skipped / Cancelled ({closedTasks.length})
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              items={senderFilterItems}
              value={senderFilter}
              onValueChange={(val) => setSenderFilter(val ?? "all")}
            >
              <SelectTrigger className="w-[172px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {senderFilterItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            {upcomingTasks.length > 0 ? (
              <AlertDialog>
                <AlertDialogTrigger
                  render={
                    <Button variant="outline" size="sm" disabled={isPending}>
                      <BanIcon data-icon="inline-start" />
                      Cancel All Queued
                    </Button>
                  }
                />
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Cancel all queued tasks?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will cancel all {upcomingTasks.length} queued/notified
                      task{upcomingTasks.length === 1 ? "" : "s"} for{" "}
                      <strong>{activeFilterSenderLabel}</strong>. This action
                      cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep Tasks</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={handleCancelAll}
                    >
                      Cancel {upcomingTasks.length} Task
                      {upcomingTasks.length === 1 ? "" : "s"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
          </div>
        </div>

        <TabsContent value="upcoming" className="mt-4">
          {renderTaskList(upcomingTasks, "No upcoming tasks")}
        </TabsContent>
        <TabsContent value="sent" className="mt-4">
          {renderTaskList(sentTasks, "No sent tasks yet")}
        </TabsContent>
        <TabsContent value="closed" className="mt-4">
          {renderTaskList(closedTasks, "No skipped or cancelled tasks")}
        </TabsContent>
      </Tabs>

      {/* Edit Task Message Dialog */}
      <Dialog
        open={Boolean(editingTask)}
        onOpenChange={(open) => {
          if (!open) setEditingTask(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Task Message</DialogTitle>
            <DialogDescription>
              {editingTask?.leads
                ? `Customize the message for ${editingTask.leads.full_name}.`
                : "Customize the scheduled message body."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveMessage} className="flex flex-col gap-4">
            <Textarea
              rows={6}
              required
              value={draftMessage}
              onChange={(e) => setDraftMessage(e.target.value)}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingTask(null)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <Loader2Icon
                    data-icon="inline-start"
                    className="animate-spin"
                  />
                ) : (
                  <SaveIcon data-icon="inline-start" />
                )}
                Save Message
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
