"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateLeadStatus } from "@/actions/leads";
import {
  LEAD_STATUS_ITEMS,
  LEAD_STATUS_META,
  type LeadStatus,
} from "@/lib/constants";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type LeadStatusSelectProps = {
  leadId: string;
  status: string;
  size?: "sm" | "default";
  onStatusChanged?: (newStatus: LeadStatus) => void;
};

export function LeadStatusSelect({
  leadId,
  status,
  size = "sm",
  onStatusChanged,
}: LeadStatusSelectProps) {
  const [currentStatus, setCurrentStatus] = useState<string>(status);
  const [isPending, startTransition] = useTransition();

  const items = LEAD_STATUS_ITEMS.map((item) => ({
    label: item.label,
    value: item.value,
  }));

  function handleChange(value: string | null) {
    if (!value || value === currentStatus) return;

    const prev = currentStatus;
    setCurrentStatus(value);

    startTransition(async () => {
      const result = await updateLeadStatus(leadId, value);
      if (!result.ok) {
        setCurrentStatus(prev);
        toast.error(result.error);
        return;
      }

      const label = LEAD_STATUS_META[result.data.status].label;
      if (result.data.cancelledTasks > 0) {
        toast.success(
          `Marked ${label} — auto-stopped ${result.data.cancelledTasks} queued task${result.data.cancelledTasks === 1 ? "" : "s"}.`
        );
      } else {
        toast.success(`Status updated to ${label}.`);
      }

      onStatusChanged?.(result.data.status);
    });
  }

  return (
    <Select
      items={items}
      value={currentStatus}
      onValueChange={handleChange}
      disabled={isPending}
    >
      <SelectTrigger size={size} className="w-[132px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
