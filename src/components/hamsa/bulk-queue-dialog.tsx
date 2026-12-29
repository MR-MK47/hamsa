"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2Icon,
  DicesIcon,
  ListChecksIcon,
  Loader2Icon,
  SendIcon,
} from "lucide-react";
import { toast } from "sonner";
import { bulkQueueLeads, type BulkQueueReport } from "@/actions/queue";
import { AUTO_STOP_STATUSES, type LeadStatus } from "@/lib/constants";
import { resolveSenderForLead } from "@/lib/scheduler";
import {
  renderMessageTemplate,
  TEMPLATE_VARIABLES,
} from "@/lib/templates";
import type { Tables } from "@/types/database";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export type QueueableLead = {
  id: string;
  full_name: string;
  first_name: string | null;
  company: string | null;
  role: string | null;
  phone_e164: string | null;
  linkedin_url: string | null;
  global_status: string;
};

type BulkQueueDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedLeads: QueueableLead[];
  senderAccounts: Tables<"sender_accounts">[];
  templates: Tables<"message_templates">[];
  onQueued?: (report: BulkQueueReport) => void;
};

const FALLBACK_PREVIEW_LEAD: QueueableLead = {
  id: "sample",
  full_name: "Lead Name",
  first_name: "Friend",
  company: "Company",
  role: "Role",
  phone_e164: null,
  linkedin_url: null,
  global_status: "new",
};

export function BulkQueueDialog({
  open,
  onOpenChange,
  selectedLeads,
  senderAccounts,
  templates,
  onQueued,
}: BulkQueueDialogProps) {
  const router = useRouter();
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [isPending, startTransition] = useTransition();

  const [channel, setChannel] = useState<"whatsapp" | "linkedin">("whatsapp");
  const [routingMode, setRoutingMode] = useState<"auto" | "manual">("auto");
  const [manualSenderId, setManualSenderId] = useState<string>("none");
  const [fallbackSenderId, setFallbackSenderId] = useState<string>("none");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("custom");
  const [messageTemplate, setMessageTemplate] = useState<string>("");
  const [minGapMinutes, setMinGapMinutes] = useState<string>("8");
  const [maxGapMinutes, setMaxGapMinutes] = useState<string>("22");
  const [skipWeekends, setSkipWeekends] = useState<boolean>(false);
  const [rerollKey, setRerollKey] = useState(0);
  const [report, setReport] = useState<BulkQueueReport | null>(null);

  const activeChannelSenders = useMemo(
    () =>
      senderAccounts.filter((s) => s.is_active && s.channel === channel),
    [senderAccounts, channel]
  );

  const channelTemplates = useMemo(
    () => templates.filter((t) => t.channel === channel),
    [templates, channel]
  );

  const templateItems = useMemo(
    () => [
      { label: "Custom message", value: "custom" },
      ...channelTemplates.map((t) => ({ label: t.name, value: t.id })),
    ],
    [channelTemplates]
  );

  const senderItems = useMemo(
    () => [
      { label: "Select sender...", value: "none" },
      ...activeChannelSenders.map((s) => ({
        label: s.country_prefix
          ? `${s.label} (${s.country_prefix})`
          : s.label,
        value: s.id,
      })),
    ],
    [activeChannelSenders]
  );

  const fallbackItems = useMemo(
    () => [
      { label: "No fallback (skip unmatched)", value: "none" },
      ...activeChannelSenders.map((s) => ({
        label: s.country_prefix
          ? `${s.label} (${s.country_prefix})`
          : s.label,
        value: s.id,
      })),
    ],
    [activeChannelSenders]
  );

  const effectiveManualSenderId =
    manualSenderId !== "none" &&
    activeChannelSenders.some((s) => s.id === manualSenderId)
      ? manualSenderId
      : (activeChannelSenders[0]?.id ?? "none");

  const effectiveFallbackSenderId =
    fallbackSenderId !== "none" &&
    activeChannelSenders.some((s) => s.id === fallbackSenderId)
      ? fallbackSenderId
      : "none";

  // Live routing breakdown for WhatsApp auto-route
  const routingBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    let unmatched = 0;
    let missingContact = 0;
    let autoStopped = 0;

    for (const lead of selectedLeads) {
      if (AUTO_STOP_STATUSES.has(lead.global_status as LeadStatus)) {
        autoStopped += 1;
        continue;
      }
      if (channel === "whatsapp" && !lead.phone_e164?.trim()) {
        missingContact += 1;
        continue;
      }
      if (channel === "linkedin" && !lead.linkedin_url?.trim()) {
        missingContact += 1;
        continue;
      }

      const resolved = resolveSenderForLead(
        lead,
        activeChannelSenders,
        channel,
        channel === "linkedin" || routingMode === "manual"
          ? effectiveManualSenderId === "none"
            ? null
            : effectiveManualSenderId
          : null
      );

      if (resolved) {
        counts.set(resolved.id, (counts.get(resolved.id) ?? 0) + 1);
      } else {
        unmatched += 1;
      }
    }

    return { counts, unmatched, missingContact, autoStopped };
  }, [
    selectedLeads,
    activeChannelSenders,
    channel,
    routingMode,
    effectiveManualSenderId,
  ]);

  const previewLead = selectedLeads[0] ?? FALLBACK_PREVIEW_LEAD;

  const previewText = useMemo(() => {
    void rerollKey;
    if (!messageTemplate.trim()) return "";
    return renderMessageTemplate(messageTemplate, previewLead);
  }, [messageTemplate, previewLead, rerollKey]);

  function handleChannelChange(next: string) {
    const ch = next === "linkedin" ? "linkedin" : "whatsapp";
    setChannel(ch);
    setSelectedTemplateId("custom");
    setManualSenderId("none");
    setFallbackSenderId("none");
    setReport(null);
  }

  function handleTemplateChange(val: string | null) {
    const id = val ?? "custom";
    setSelectedTemplateId(id);
    if (id === "custom") return;
    const found = channelTemplates.find((t) => t.id === id);
    if (found) {
      setMessageTemplate(found.body);
      setRerollKey((k) => k + 1);
    }
  }

  function insertToken(token: string) {
    const el = bodyRef.current;
    if (!el) {
      setMessageTemplate((prev) => (prev ? `${prev} ${token}` : token));
      return;
    }

    const start = el.selectionStart ?? messageTemplate.length;
    const end = el.selectionEnd ?? messageTemplate.length;
    const next =
      messageTemplate.slice(0, start) + token + messageTemplate.slice(end);
    setMessageTemplate(next);

    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setReport(null);
    }
    onOpenChange(nextOpen);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!messageTemplate.trim()) {
      toast.error("Please enter a message or choose a template.");
      return;
    }
    if (activeChannelSenders.length === 0) {
      toast.error(`No active ${channel} sender accounts found.`);
      return;
    }

    startTransition(async () => {
      const effectiveMode = channel === "linkedin" ? "manual" : routingMode;
      const result = await bulkQueueLeads({
        leadIds: selectedLeads.map((l) => l.id),
        channel,
        routingMode: effectiveMode,
        manualSenderId:
          effectiveMode === "manual" && effectiveManualSenderId !== "none"
            ? effectiveManualSenderId
            : null,
        fallbackSenderId:
          effectiveMode === "auto" && effectiveFallbackSenderId !== "none"
            ? effectiveFallbackSenderId
            : null,
        messageTemplate,
        minGapMinutes: Number(minGapMinutes) || 8,
        maxGapMinutes: Number(maxGapMinutes) || 22,
        skipWeekends,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setReport(result.data);
      toast.success(
        `Queued ${result.data.queued} task${result.data.queued === 1 ? "" : "s"}.`
      );
      onQueued?.(result.data);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Queue Outreach ({selectedLeads.length} lead
            {selectedLeads.length === 1 ? "" : "s"})
          </DialogTitle>
          <DialogDescription>
            Schedule timezone-aware, randomly staggered outreach tasks with
            per-lead variable interpolation and spintax.
          </DialogDescription>
        </DialogHeader>

        {report ? (
          <div className="flex flex-col gap-4">
            <Alert>
              <CheckCircle2Icon />
              <AlertTitle>Queueing complete</AlertTitle>
              <AlertDescription className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
                  <div className="rounded-lg border bg-card p-2.5">
                    <p className="text-xs text-muted-foreground">Queued</p>
                    <p className="text-xl font-semibold text-foreground">
                      {report.queued}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-card p-2.5">
                    <p className="text-xs text-muted-foreground">
                      Already Queued
                    </p>
                    <p className="text-xl font-semibold text-foreground">
                      {report.skippedAlreadyQueued}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-card p-2.5">
                    <p className="text-xs text-muted-foreground">
                      Missing Contact
                    </p>
                    <p className="text-xl font-semibold text-foreground">
                      {report.skippedMissingContact}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-card p-2.5">
                    <p className="text-xs text-muted-foreground">
                      Auto-Stopped
                    </p>
                    <p className="text-xl font-semibold text-foreground">
                      {report.skippedAutoStop}
                    </p>
                  </div>
                  <div className="rounded-lg border bg-card p-2.5">
                    <p className="text-xs text-muted-foreground">No Sender</p>
                    <p className="text-xl font-semibold text-foreground">
                      {report.skippedNoSender}
                    </p>
                  </div>
                </div>

                {report.perSender.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {report.perSender.map((s) => (
                      <Badge key={s.senderId} variant="outline">
                        <span
                          className="mr-1.5 inline-block size-2 rounded-full"
                          style={{ backgroundColor: s.colorHex }}
                        />
                        {s.label}: {s.count}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </AlertDescription>
            </Alert>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => handleOpenChange(false)}
              >
                Close
              </Button>
              <Button
                render={<Link href="/queue" />}
                nativeButton={false}
                onClick={() => handleOpenChange(false)}
              >
                <ListChecksIcon data-icon="inline-start" />
                View Queue
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Tabs value={channel} onValueChange={handleChannelChange}>
              <TabsList className="w-full sm:w-fit">
                <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
                <TabsTrigger value="linkedin">LinkedIn</TabsTrigger>
              </TabsList>
            </Tabs>

            <FieldGroup className="gap-3">
              {/* Routing */}
              {channel === "whatsapp" ? (
                <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={routingMode === "auto" ? "default" : "outline"}
                      onClick={() => setRoutingMode("auto")}
                    >
                      Auto-Route by Prefix
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={routingMode === "manual" ? "default" : "outline"}
                      onClick={() => setRoutingMode("manual")}
                    >
                      Manual Single Sender
                    </Button>
                  </div>

                  {routingMode === "auto" ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {activeChannelSenders.map((sender) => {
                          const cnt = routingBreakdown.counts.get(sender.id) ?? 0;
                          return (
                            <Badge key={sender.id} variant="outline">
                              <span
                                className="mr-1.5 inline-block size-2 rounded-full"
                                style={{ backgroundColor: sender.color_hex }}
                              />
                              {sender.label} ({sender.country_prefix ?? "—"}):{" "}
                              {cnt}
                            </Badge>
                          );
                        })}
                        {routingBreakdown.unmatched > 0 ? (
                          <Badge variant="secondary">
                            Unmatched: {routingBreakdown.unmatched}
                          </Badge>
                        ) : null}
                        {routingBreakdown.missingContact > 0 ? (
                          <Badge variant="destructive">
                            No phone: {routingBreakdown.missingContact}
                          </Badge>
                        ) : null}
                        {routingBreakdown.autoStopped > 0 ? (
                          <Badge variant="outline">
                            Auto-stopped: {routingBreakdown.autoStopped}
                          </Badge>
                        ) : null}
                      </div>

                      {routingBreakdown.unmatched > 0 ? (
                        <Field>
                          <FieldLabel>
                            Fallback sender for unmatched prefixes
                          </FieldLabel>
                          <Select
                            items={fallbackItems}
                            value={effectiveFallbackSenderId}
                            onValueChange={(val) =>
                              setFallbackSenderId(val ?? "none")
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent alignItemWithTrigger={false}>
                              <SelectGroup>
                                {fallbackItems.map((item) => (
                                  <SelectItem
                                    key={item.value}
                                    value={item.value}
                                  >
                                    {item.label}
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        </Field>
                      ) : null}
                    </div>
                  ) : (
                    <Field>
                      <FieldLabel>WhatsApp Sender Account</FieldLabel>
                      <Select
                        items={senderItems}
                        value={effectiveManualSenderId}
                        onValueChange={(val) =>
                          setManualSenderId(val ?? "none")
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {senderItems.map((item) => (
                              <SelectItem key={item.value} value={item.value}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
                  <Field>
                    <FieldLabel>LinkedIn Sender Account</FieldLabel>
                    <Select
                      items={senderItems}
                      value={effectiveManualSenderId}
                      onValueChange={(val) => setManualSenderId(val ?? "none")}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {senderItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  {routingBreakdown.missingContact > 0 ||
                  routingBreakdown.autoStopped > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {routingBreakdown.missingContact > 0 ? (
                        <Badge variant="destructive">
                          No LinkedIn URL: {routingBreakdown.missingContact}
                        </Badge>
                      ) : null}
                      {routingBreakdown.autoStopped > 0 ? (
                        <Badge variant="outline">
                          Auto-stopped: {routingBreakdown.autoStopped}
                        </Badge>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Template picker */}
              <Field>
                <FieldLabel>Template</FieldLabel>
                <Select
                  items={templateItems}
                  value={selectedTemplateId}
                  onValueChange={handleTemplateChange}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {templateItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              {/* Message editor */}
              <Field>
                <FieldLabel htmlFor="bulk-message-body">Message *</FieldLabel>
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {TEMPLATE_VARIABLES.map((v) => (
                    <Button
                      key={v.key}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => insertToken(v.token)}
                    >
                      {v.token}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => insertToken("{Hey|Hi|Hello}")}
                  >
                    {"{Hey|Hi|Hello}"}
                  </Button>
                </div>
                <Textarea
                  ref={bodyRef}
                  id="bulk-message-body"
                  required
                  rows={4}
                  placeholder="{Hey|Hi|Hello} {{first_name}}, quick question about {{company}}..."
                  value={messageTemplate}
                  onChange={(e) => setMessageTemplate(e.target.value)}
                />
              </Field>

              {/* Live preview */}
              <div className="flex flex-col gap-1.5 rounded-lg border bg-muted/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Preview for {previewLead.full_name}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setRerollKey((k) => k + 1)}
                    disabled={!messageTemplate.trim()}
                  >
                    <DicesIcon data-icon="inline-start" />
                    Re-roll
                  </Button>
                </div>
                <p className="min-h-[2.5rem] whitespace-pre-wrap text-sm">
                  {previewText || "Write a message to preview rendered output."}
                </p>
              </div>

              {/* Jitter controls */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="jitter-min">Min gap (min)</FieldLabel>
                  <Input
                    id="jitter-min"
                    type="number"
                    min={1}
                    max={240}
                    value={minGapMinutes}
                    onChange={(e) => setMinGapMinutes(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="jitter-max">Max gap (min)</FieldLabel>
                  <Input
                    id="jitter-max"
                    type="number"
                    min={1}
                    max={240}
                    value={maxGapMinutes}
                    onChange={(e) => setMaxGapMinutes(e.target.value)}
                  />
                </Field>
                <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 sm:mt-5 sm:h-8 sm:py-0">
                  <span className="text-xs font-medium">Skip Sat/Sun</span>
                  <Switch
                    aria-label="Skip Saturday and Sunday"
                    checked={skipWeekends}
                    onCheckedChange={(checked) =>
                      setSkipWeekends(Boolean(checked))
                    }
                  />
                </div>
              </div>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  isPending ||
                  !messageTemplate.trim() ||
                  activeChannelSenders.length === 0
                }
              >
                {isPending ? (
                  <Loader2Icon
                    data-icon="inline-start"
                    className="animate-spin"
                  />
                ) : (
                  <SendIcon data-icon="inline-start" />
                )}
                Schedule {selectedLeads.length} Lead
                {selectedLeads.length === 1 ? "" : "s"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
