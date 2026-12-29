"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  DicesIcon,
  FileTextIcon,
  Loader2Icon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import {
  createTemplate,
  deleteTemplate,
  updateTemplate,
} from "@/actions/templates";
import {
  renderMessageTemplate,
  SAMPLE_TEMPLATE_LEAD,
  TEMPLATE_VARIABLES,
} from "@/lib/templates";
import type { Tables } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

type MessageTemplate = Tables<"message_templates">;

const CHANNEL_ITEMS = [
  { label: "WhatsApp", value: "whatsapp" },
  { label: "LinkedIn", value: "linkedin" },
] as const;

export function TemplatesClient({
  templates,
}: {
  templates: MessageTemplate[];
}) {
  const router = useRouter();
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [isPending, startTransition] = useTransition();

  const [tab, setTab] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] =
    useState<MessageTemplate | null>(null);

  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"whatsapp" | "linkedin">("whatsapp");
  const [body, setBody] = useState("");
  const [rerollKey, setRerollKey] = useState(0);

  function openNewDialog(defaultChannel: "whatsapp" | "linkedin" = "whatsapp") {
    setEditingTemplate(null);
    setName("");
    setChannel(defaultChannel);
    setBody("");
    setRerollKey((k) => k + 1);
    setDialogOpen(true);
  }

  function openEditDialog(template: MessageTemplate) {
    setEditingTemplate(template);
    setName(template.name);
    setChannel(template.channel === "linkedin" ? "linkedin" : "whatsapp");
    setBody(template.body);
    setRerollKey((k) => k + 1);
    setDialogOpen(true);
  }

  function insertToken(token: string) {
    const el = bodyRef.current;
    if (!el) {
      setBody((prev) => (prev ? `${prev} ${token}` : token));
      return;
    }

    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);

    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  }

  const previewText = useMemo(() => {
    void rerollKey;
    if (!body.trim()) return "";
    return renderMessageTemplate(body, SAMPLE_TEMPLATE_LEAD);
  }, [body, rerollKey]);

  function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const result = editingTemplate
        ? await updateTemplate(editingTemplate.id, { name, channel, body })
        : await createTemplate({ name, channel, body });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        editingTemplate ? "Template updated." : "Template created."
      );
      setDialogOpen(false);
      router.refresh();
    });
  }

  function handleDelete(template: MessageTemplate) {
    const confirmed = window.confirm(`Delete template "${template.name}"?`);
    if (!confirmed) return;

    startTransition(async () => {
      const result = await deleteTemplate(template.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Template deleted.");
      router.refresh();
    });
  }

  function filterTemplates(activeTab: string) {
    if (activeTab === "whatsapp") {
      return templates.filter((t) => t.channel === "whatsapp");
    }
    if (activeTab === "linkedin") {
      return templates.filter((t) => t.channel === "linkedin");
    }
    return templates;
  }

  const channelItems = CHANNEL_ITEMS.map((item) => ({
    label: item.label,
    value: item.value,
  }));

  function renderGrid(items: MessageTemplate[]) {
    if (items.length === 0) {
      return (
        <Empty className="border py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileTextIcon />
            </EmptyMedia>
            <EmptyTitle>No templates yet</EmptyTitle>
            <EmptyDescription>
              Create reusable WhatsApp or LinkedIn templates with merge
              variables and spintax variations.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              variant="outline"
              onClick={() =>
                openNewDialog(tab === "linkedin" ? "linkedin" : "whatsapp")
              }
            >
              <PlusIcon data-icon="inline-start" />
              New Template
            </Button>
          </EmptyContent>
        </Empty>
      );
    }

    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {items.map((template) => (
          <Card key={template.id}>
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle className="truncate">{template.name}</CardTitle>
                <Badge
                  variant={
                    template.channel === "whatsapp" ? "secondary" : "outline"
                  }
                >
                  {template.channel === "whatsapp" ? "WhatsApp" : "LinkedIn"}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Created{" "}
                {new Date(template.created_at).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="line-clamp-4 whitespace-pre-wrap text-sm text-muted-foreground">
                {template.body}
              </p>
            </CardContent>
            <CardFooter className="justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => openEditDialog(template)}
                disabled={isPending}
              >
                <PencilIcon data-icon="inline-start" />
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleDelete(template)}
                disabled={isPending}
              >
                <Trash2Icon data-icon="inline-start" />
                Delete
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={tab} onValueChange={setTab} className="w-full">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList>
              <TabsTrigger value="all">All ({templates.length})</TabsTrigger>
              <TabsTrigger value="whatsapp">
                WhatsApp (
                {templates.filter((t) => t.channel === "whatsapp").length})
              </TabsTrigger>
              <TabsTrigger value="linkedin">
                LinkedIn (
                {templates.filter((t) => t.channel === "linkedin").length})
              </TabsTrigger>
            </TabsList>

            <Button
              onClick={() =>
                openNewDialog(tab === "linkedin" ? "linkedin" : "whatsapp")
              }
            >
              <PlusIcon data-icon="inline-start" />
              New Template
            </Button>
          </div>

          <TabsContent value="all" className="mt-4">
            {renderGrid(filterTemplates("all"))}
          </TabsContent>
          <TabsContent value="whatsapp" className="mt-4">
            {renderGrid(filterTemplates("whatsapp"))}
          </TabsContent>
          <TabsContent value="linkedin" className="mt-4">
            {renderGrid(filterTemplates("linkedin"))}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingTemplate ? "Edit Template" : "New Template"}
            </DialogTitle>
            <DialogDescription>
              Use merge variables and spintax groups like{" "}
              <code className="font-mono text-xs">{"{Hey|Hi|Hello}"}</code> so
              every queued lead receives a unique message.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="flex flex-col gap-4">
            <FieldGroup className="gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="template-name">Template Name *</FieldLabel>
                  <Input
                    id="template-name"
                    required
                    placeholder="Oman Logistics Intro"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel>Channel</FieldLabel>
                  <Select
                    items={channelItems}
                    value={channel}
                    onValueChange={(val) =>
                      setChannel(val === "linkedin" ? "linkedin" : "whatsapp")
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {channelItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="template-body">Message Body *</FieldLabel>
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {TEMPLATE_VARIABLES.map((v) => (
                    <Button
                      key={v.key}
                      type="button"
                      variant="outline"
                      size="sm"
                      title={v.description}
                      onClick={() => insertToken(v.token)}
                    >
                      {v.token}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    title="Insert spintax variation group"
                    onClick={() => insertToken("{Hey|Hi|Hello}")}
                  >
                    {"{Hey|Hi|Hello}"}
                  </Button>
                </div>
                <Textarea
                  ref={bodyRef}
                  id="template-body"
                  required
                  rows={5}
                  placeholder="{Hey|Hi|Hello} {{first_name}}, saw you lead {{role}} at {{company}}..."
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </Field>
            </FieldGroup>

            <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Live Preview ({SAMPLE_TEMPLATE_LEAD.full_name} ·{" "}
                  {SAMPLE_TEMPLATE_LEAD.company})
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRerollKey((k) => k + 1)}
                  disabled={!body.trim()}
                >
                  <DicesIcon data-icon="inline-start" />
                  Re-roll Spintax
                </Button>
              </div>
              <p className="min-h-[3rem] whitespace-pre-wrap text-sm">
                {previewText || "Start typing a message above to preview it..."}
              </p>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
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
                ) : null}
                {editingTemplate ? "Save Changes" : "Create Template"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
