"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DateTime } from "luxon";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  BanIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClockIcon,
  CopyIcon,
  ExternalLinkIcon,
  HistoryIcon,
  Loader2Icon,
  MessageSquareReplyIcon,
  SendIcon,
  SkipForwardIcon,
  SmartphoneIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  markTaskReplied,
  markTaskSent,
  skipTaskFromMobile,
  snoozeTaskFromMobile,
} from "@/actions/tasks";
import { AUTO_STOP_STATUSES, LEAD_STATUS_META, type LeadStatus } from "@/lib/constants";
import {
  buildLinkedInUrl,
  buildWhatsAppAndroidIntent,
  buildWhatsAppWebUrl,
  getAndroidPackageLabel,
} from "@/lib/deep-links";
import type { Tables } from "@/types/database";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type TaskExecutionClientProps = {
  task: Tables<"outreach_tasks">;
  lead: Tables<"leads">;
  sender: Tables<"sender_accounts">;
  recentLogs: Tables<"activity_logs">[];
};

const emptySubscribe = () => () => {};

function formatInZone(iso: string, zone: string): string {
  const dt = DateTime.fromISO(iso, { zone: "utc" }).setZone(zone || "UTC");
  if (!dt.isValid) return iso;
  return dt.toFormat("ccc, MMM d · HH:mm ZZZZ");
}

function LocalTimeLine({ iso }: { iso: string }) {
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

function formatEventLabel(eventType: string): string {
  return eventType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

type PostActionState = {
  title: string;
  description: string;
  nextTaskId: string | null;
};

export function TaskExecutionClient({
  task,
  lead,
  sender,
  recentLogs,
}: TaskExecutionClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const isWhatsApp = task.channel === "whatsapp";
  const firstName =
    lead.first_name?.trim() ||
    lead.full_name.trim().split(/\s+/)[0] ||
    "there";

  const [message, setMessage] = useState(task.message_body);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [copiedContact, setCopiedContact] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);

  const [scheduleFollowUp, setScheduleFollowUp] = useState(false);
  const [followUpMessage, setFollowUpMessage] = useState(
    `Hey ${firstName}, just bumping this up in case it got buried.`
  );

  const [replyDialogOpen, setReplyDialogOpen] = useState(false);
  const [replyNote, setReplyNote] = useState("");
  const [postAction, setPostAction] = useState<PostActionState | null>(null);

  const [currentTaskStatus, setCurrentTaskStatus] = useState(task.status);
  const [currentLeadStatus, setCurrentLeadStatus] = useState<LeadStatus>(
    lead.global_status as LeadStatus
  );

  const isTaskActive =
    currentTaskStatus === "queued" || currentTaskStatus === "notified";
  const isLeadAutoStopped = AUTO_STOP_STATUSES.has(currentLeadStatus);
  const showWarningBanner = !postAction && (!isTaskActive || isLeadAutoStopped);

  const primaryContactValue = isWhatsApp
    ? lead.phone_e164?.trim() ?? ""
    : lead.linkedin_url?.trim() ?? "";

  const waWebUrl = isWhatsApp
    ? buildWhatsAppWebUrl(lead.phone_e164, message)
    : null;
  const waIntentUrl = isWhatsApp
    ? buildWhatsAppAndroidIntent(
        lead.phone_e164,
        message,
        sender.android_package
      )
    : null;
  const linkedInUrl = !isWhatsApp ? buildLinkedInUrl(lead.linkedin_url) : null;

  const senderHint = isWhatsApp
    ? getAndroidPackageLabel(sender.android_package)
    : "LinkedIn";
  const bannerLabel = isWhatsApp
    ? `USE ${sender.label.toUpperCase()}${sender.country_prefix ? ` (${sender.country_prefix})` : ""} · ${senderHint}`
    : `USE ${sender.label.toUpperCase()} · ${senderHint}`;

  const leadStatusMeta =
    LEAD_STATUS_META[currentLeadStatus] ?? LEAD_STATUS_META.new;

  async function handleCopyMessage() {
    if (!message.trim()) {
      toast.error("Message is empty.");
      return;
    }
    const ok = await copyText(message);
    if (ok) {
      setCopiedMessage(true);
      toast.success("Message copied to clipboard");
      setTimeout(() => setCopiedMessage(false), 2000);
    } else {
      toast.error("Could not copy automatically. Select and copy manually.");
    }
  }

  async function handleCopyContact() {
    if (!primaryContactValue) {
      toast.error(isWhatsApp ? "No phone number on file." : "No LinkedIn URL on file.");
      return;
    }
    const ok = await copyText(primaryContactValue);
    if (ok) {
      setCopiedContact(true);
      toast.success(isWhatsApp ? "Phone number copied" : "LinkedIn URL copied");
      setTimeout(() => setCopiedContact(false), 2000);
    } else {
      toast.error("Could not copy automatically.");
    }
  }

  function handleMarkSent() {
    if (!message.trim()) {
      toast.error("Message body cannot be empty.");
      return;
    }

    startTransition(async () => {
      const result = await markTaskSent({
        taskId: task.id,
        finalMessageBody: message,
        scheduleFollowUpDays: scheduleFollowUp ? 3 : null,
        followUpMessage: scheduleFollowUp ? followUpMessage : null,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setCurrentTaskStatus("sent");
      if (currentLeadStatus === "new") {
        setCurrentLeadStatus("in_progress");
      }

      const followUpNote = result.data.followUpScheduledFor
        ? ` Follow-up scheduled for ${formatInZone(result.data.followUpScheduledFor, sender.timezone)}.`
        : "";

      toast.success("Task marked as sent");
      setPostAction({
        title: "Marked as sent",
        description: `Logged to ${lead.full_name}'s timeline.${followUpNote}`,
        nextTaskId: result.data.nextTaskId,
      });
      router.refresh();
    });
  }

  function handleConfirmReplied() {
    startTransition(async () => {
      const result = await markTaskReplied({
        taskId: task.id,
        note: replyNote,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setReplyDialogOpen(false);
      setCurrentLeadStatus("replied");
      if (isTaskActive) {
        setCurrentTaskStatus("sent");
      }

      const stopped = result.data.cancelledCount;
      const description =
        stopped > 0
          ? `${lead.full_name} marked as Replied. Auto-stopped ${stopped} remaining task${stopped === 1 ? "" : "s"} across all channels.`
          : `${lead.full_name} marked as Replied.`;

      toast.success("Marked as replied — auto-stop applied");
      setPostAction({
        title: "Replied — Auto-Stopped",
        description,
        nextTaskId: result.data.nextTaskId,
      });
      router.refresh();
    });
  }

  function handleSnooze() {
    startTransition(async () => {
      const result = await snoozeTaskFromMobile({
        taskId: task.id,
        hours: 2,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setCurrentTaskStatus("queued");
      toast.success("Snoozed for 2 hours");
      setPostAction({
        title: "Snoozed +2h",
        description: `Rescheduled for ${formatInZone(result.data.scheduledFor, sender.timezone)}.`,
        nextTaskId: result.data.nextTaskId,
      });
      router.refresh();
    });
  }

  function handleSkip(reason: "skipped" | "no_whatsapp") {
    startTransition(async () => {
      const result = await skipTaskFromMobile({
        taskId: task.id,
        reason,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      if (reason === "no_whatsapp") {
        setCurrentTaskStatus("failed");
        const extra =
          result.data.cancelledOtherCount > 0
            ? ` Cancelled ${result.data.cancelledOtherCount} other WhatsApp task${result.data.cancelledOtherCount === 1 ? "" : "s"}.`
            : "";
        toast.success("Marked as not on WhatsApp");
        setPostAction({
          title: "Not on WhatsApp",
          description: `Marked failed and logged to timeline.${extra}`,
          nextTaskId: result.data.nextTaskId,
        });
      } else {
        setCurrentTaskStatus("skipped");
        toast.success("Task skipped");
        setPostAction({
          title: "Task skipped",
          description: "Logged to lead timeline.",
          nextTaskId: result.data.nextTaskId,
        });
      }

      router.refresh();
    });
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-background">
      {/* Slim Top Bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur">
        <Link
          href="/queue"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          Queue
        </Link>
        <Link
          href={`/leads/${lead.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Lead Details
          <ArrowRightIcon className="size-4" />
        </Link>
      </header>

      <main className="flex flex-1 flex-col gap-4 p-4 pb-6">
        {/* Giant Color-Coded Sender Banner */}
        <div
          className="rounded-2xl px-4 py-4 text-white shadow-sm"
          style={{ backgroundColor: sender.color_hex }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold tracking-wider text-white/80 uppercase">
                Active Sender Account
              </span>
              <h1 className="text-lg leading-snug font-bold tracking-tight">
                {bannerLabel}
              </h1>
            </div>
            <Badge className="shrink-0 border-white/30 bg-white/20 text-white capitalize hover:bg-white/25">
              {currentTaskStatus}
            </Badge>
          </div>
        </div>

        {/* Loud Safety Warning Banner */}
        {showWarningBanner && (
          <Alert variant="destructive">
            <AlertTriangleIcon className="size-4" />
            <AlertTitle>
              {isLeadAutoStopped
                ? `Do not double-message — Lead is "${leadStatusMeta.label}"`
                : `Task already marked "${currentTaskStatus}"`}
            </AlertTitle>
            <AlertDescription>
              {isLeadAutoStopped
                ? "This lead has already replied, booked, or been marked Do Not Contact. Double-check before sending anything."
                : "This task is no longer active in your queue. Only send again if you intend to follow up manually."}
            </AlertDescription>
          </Alert>
        )}

        {/* Post-Action Confirmation Banner */}
        {postAction && (
          <Card className="border-emerald-500/40 bg-emerald-500/5">
            <CardContent className="flex flex-col gap-3 p-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="flex flex-col gap-0.5">
                  <p className="font-semibold text-foreground">
                    {postAction.title}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {postAction.description}
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                {postAction.nextTaskId && (
                  <Button
                    nativeButton={false}
                    render={<Link href={`/task/${postAction.nextTaskId}`} />}
                    className="h-11 flex-1"
                  >
                    Open Next Ready Task
                    <ArrowRightIcon data-icon="inline-end" />
                  </Button>
                )}
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href="/queue" />}
                  className={postAction.nextTaskId ? "h-11" : "h-11 flex-1"}
                >
                  Back to Queue
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Lead Context Card */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 className="truncate text-lg font-semibold tracking-tight">
                  {lead.full_name}
                </h2>
                {(lead.role || lead.company) && (
                  <p className="text-sm text-muted-foreground">
                    {[lead.role, lead.company].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <Badge variant={leadStatusMeta.variant} className="shrink-0">
                {leadStatusMeta.label}
              </Badge>
            </div>

            <div className="flex flex-col gap-1 text-sm">
              {primaryContactValue && (
                <p className="truncate font-mono text-xs text-foreground">
                  {primaryContactValue}
                </p>
              )}
              <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <ClockIcon className="size-3.5 shrink-0" />
                  {formatInZone(task.scheduled_for, sender.timezone)}
                </span>
                <span className="pl-5">
                  <LocalTimeLine iso={task.scheduled_for} />
                </span>
              </div>
            </div>

            {/* Collapsible Recent Activity */}
            <div className="border-t pt-2.5">
              <button
                type="button"
                onClick={() => setActivityOpen((prev) => !prev)}
                className="flex w-full items-center justify-between text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <HistoryIcon className="size-3.5" />
                  Recent Activity ({recentLogs.length})
                </span>
                {activityOpen ? (
                  <ChevronUpIcon className="size-4" />
                ) : (
                  <ChevronDownIcon className="size-4" />
                )}
              </button>

              {activityOpen && (
                <div className="mt-2.5 flex flex-col gap-2">
                  {recentLogs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No previous activity logged for this lead.
                    </p>
                  ) : (
                    recentLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-lg border bg-muted/40 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium capitalize">
                            {log.channel} · {formatEventLabel(log.event_type)}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {formatInZone(log.created_at, sender.timezone)}
                          </span>
                        </div>
                        {log.payload_text && (
                          <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-muted-foreground">
                            {log.payload_text}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Copy-First Action Block */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="task-message" className="text-sm font-medium">
                Message
              </Label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {message.length} chars
              </span>
            </div>

            <Textarea
              id="task-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              className="min-h-36 resize-y text-base leading-relaxed"
              placeholder="Write your outreach message..."
            />

            {/* Primary Copy-First Buttons */}
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                size="lg"
                onClick={handleCopyMessage}
                className="h-12 w-full text-base font-semibold"
              >
                {copiedMessage ? (
                  <>
                    <CheckIcon data-icon="inline-start" />
                    Copied!
                  </>
                ) : (
                  <>
                    <CopyIcon data-icon="inline-start" />
                    Copy Message
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={handleCopyContact}
                disabled={!primaryContactValue}
                className="h-12 w-full text-base font-medium"
              >
                {copiedContact ? (
                  <>
                    <CheckIcon data-icon="inline-start" />
                    Copied!
                  </>
                ) : (
                  <>
                    <CopyIcon data-icon="inline-start" />
                    {isWhatsApp ? "Copy Number" : "Copy LinkedIn URL"}
                  </>
                )}
              </Button>
            </div>

            {/* Secondary Optional Launch Links */}
            {(waWebUrl || waIntentUrl || linkedInUrl) && (
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t pt-3">
                {waWebUrl && (
                  <a
                    href={waWebUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <ExternalLinkIcon className="size-3.5" />
                    Open in WhatsApp
                  </a>
                )}
                {waIntentUrl && (
                  <a
                    href={waIntentUrl}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <SmartphoneIcon className="size-3.5" />
                    Open Specific App
                  </a>
                )}
                {linkedInUrl && (
                  <a
                    href={linkedInUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <ExternalLinkIcon className="size-3.5" />
                    Open LinkedIn Profile
                  </a>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Optional Day-3 Follow-Up Toggle */}
        {isTaskActive && (
          <Card>
            <CardContent className="flex flex-col gap-3 p-4">
              <div className="flex items-center justify-between gap-3">
                <Label
                  htmlFor="followup-switch"
                  className="text-sm leading-snug font-medium"
                >
                  Schedule follow-up in 3 days after marking sent
                </Label>
                <Switch
                  id="followup-switch"
                  checked={scheduleFollowUp}
                  onCheckedChange={setScheduleFollowUp}
                />
              </div>

              {scheduleFollowUp && (
                <Textarea
                  value={followUpMessage}
                  onChange={(e) => setFollowUpMessage(e.target.value)}
                  rows={2}
                  className="text-sm"
                  placeholder="Day-3 bump message..."
                />
              )}
            </CardContent>
          </Card>
        )}
      </main>

      {/* Sticky Thumb-Friendly Bottom Action Bar */}
      <footer className="sticky bottom-0 z-20 mt-auto border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              onClick={handleMarkSent}
              disabled={isPending || !isTaskActive}
              className="h-12 flex-1 bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              {isPending ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : (
                <SendIcon data-icon="inline-start" />
              )}
              Mark Sent
            </Button>

            <AlertDialog
              open={replyDialogOpen}
              onOpenChange={setReplyDialogOpen}
            >
              <AlertDialogTrigger
                render={
                  <Button
                    type="button"
                    disabled={isPending || currentLeadStatus === "replied"}
                    className="h-12 flex-1 bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700"
                  />
                }
              >
                <MessageSquareReplyIcon data-icon="inline-start" />
                Replied (Stop All)
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    Mark {lead.full_name} as Replied?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    This sets the lead status to Replied and automatically
                    cancels all remaining queued or notified tasks for this lead
                    across every channel.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <div className="flex flex-col gap-2 py-1">
                  <Label htmlFor="reply-note" className="text-xs">
                    Optional reply note
                  </Label>
                  <Textarea
                    id="reply-note"
                    value={replyNote}
                    onChange={(e) => setReplyNote(e.target.value)}
                    rows={3}
                    placeholder="e.g., Interested, asked for pricing next week..."
                  />
                </div>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleConfirmReplied}
                    disabled={isPending}
                    className="bg-blue-600 text-white hover:bg-blue-700"
                  >
                    {isPending && (
                      <Loader2Icon
                        data-icon="inline-start"
                        className="animate-spin"
                      />
                    )}
                    Confirm Replied
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleSnooze}
              disabled={isPending || !isTaskActive}
              className="h-10 flex-1 border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
            >
              <ClockIcon data-icon="inline-start" />
              Snooze +2h
            </Button>

            {isWhatsApp ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleSkip("no_whatsapp")}
                  disabled={isPending || !isTaskActive}
                  className="h-10 flex-1 border-destructive/40 text-destructive hover:bg-destructive/10"
                >
                  <BanIcon data-icon="inline-start" />
                  No WhatsApp
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => handleSkip("skipped")}
                  disabled={isPending || !isTaskActive}
                  className="h-10 px-3 text-muted-foreground"
                >
                  <SkipForwardIcon data-icon="inline-start" />
                  Skip
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => handleSkip("skipped")}
                disabled={isPending || !isTaskActive}
                className="h-10 flex-1"
              >
                <SkipForwardIcon data-icon="inline-start" />
                Skip
              </Button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
