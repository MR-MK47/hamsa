/**
 * Timezone-aware random-jitter outreach scheduler powered by Luxon.
 */
import { DateTime } from "luxon";
import type { Tables } from "@/types/database";

export type SenderAccount = Tables<"sender_accounts">;
export type OutreachChannel = "whatsapp" | "linkedin";

export type LeadRoutingTarget = {
  phone_e164?: string | null;
  linkedin_url?: string | null;
};

function randomIntInclusive(min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

/**
 * Resolves which active sender account should send to a lead on the given channel.
 * Returns null if no matching active sender is found.
 */
export function resolveSenderForLead(
  lead: LeadRoutingTarget,
  activeSenders: SenderAccount[],
  channel: OutreachChannel,
  manualSenderId?: string | null
): SenderAccount | null {
  const eligible = activeSenders.filter(
    (s) => s.is_active && s.channel === channel
  );

  if (eligible.length === 0) return null;

  if (manualSenderId) {
    return eligible.find((s) => s.id === manualSenderId) ?? null;
  }

  if (channel === "linkedin") {
    return eligible[0] ?? null;
  }

  // WhatsApp auto-routing: longest matching country_prefix against lead.phone_e164
  const phone = lead.phone_e164?.trim();
  if (!phone) return null;

  const withPrefix = eligible
    .filter((s) => Boolean(s.country_prefix?.trim()))
    .sort(
      (a, b) =>
        (b.country_prefix?.trim().length ?? 0) -
        (a.country_prefix?.trim().length ?? 0)
    );

  for (const sender of withPrefix) {
    const prefix = sender.country_prefix!.trim();
    if (phone.startsWith(prefix)) {
      return sender;
    }
  }

  return null;
}

export type ComputeScheduleInput = {
  count: number;
  sender: SenderAccount;
  existingScheduledIsoDates: string[];
  minGapMinutes: number;
  maxGapMinutes: number;
  skipWeekends: boolean;
  nowIso?: string;
};

function isWeekend(dt: DateTime): boolean {
  // Luxon weekday: 1 = Monday ... 6 = Saturday, 7 = Sunday
  return dt.weekday === 6 || dt.weekday === 7;
}

function advanceDay(dt: DateTime, skipWeekends: boolean): DateTime {
  let next = dt.startOf("day").plus({ days: 1 });
  while (skipWeekends && isWeekend(next)) {
    next = next.plus({ days: 1 });
  }
  return next;
}

function getDayWindowEnd(day: DateTime, endHour: number): DateTime {
  if (endHour >= 24) {
    return day.startOf("day").plus({ days: 1 });
  }
  return day.set({ hour: endHour, minute: 0, second: 0, millisecond: 0 });
}

/**
 * Computes staggered ISO UTC timestamps strictly within sender.timezone and
 * [window_start_hour, window_end_hour), respecting sender.daily_limit per local day.
 */
export function computeScheduledTimestamps({
  count,
  sender,
  existingScheduledIsoDates,
  minGapMinutes,
  maxGapMinutes,
  skipWeekends,
  nowIso,
}: ComputeScheduleInput): string[] {
  const dailyLimit = Math.max(0, Math.floor(sender.daily_limit));
  if (count <= 0 || dailyLimit === 0) return [];

  const zone = sender.timezone || "UTC";
  const baseNow = nowIso
    ? DateTime.fromISO(nowIso, { zone: "utc" }).setZone(zone)
    : DateTime.now().setZone(zone);
  const now: DateTime = baseNow.isValid ? baseNow : DateTime.now().setZone("UTC");
  const effectiveZone = now.zoneName ?? "UTC";

  const startHour = Math.max(0, Math.min(23, Math.floor(sender.window_start_hour)));
  const endHour = Math.max(
    startHour + 1,
    Math.min(24, Math.floor(sender.window_end_hour))
  );

  const minGap = Math.max(
    1,
    Math.floor(Math.min(minGapMinutes, maxGapMinutes))
  );
  const maxGap = Math.max(
    minGap,
    Math.floor(Math.max(minGapMinutes, maxGapMinutes))
  );

  const countByDay = new Map<string, number>();
  const lastTimeByDay = new Map<string, DateTime>();

  for (const iso of existingScheduledIsoDates) {
    const dt = DateTime.fromISO(iso, { zone: "utc" }).setZone(effectiveZone);
    if (!dt.isValid) continue;
    const key = dt.toFormat("yyyy-MM-dd");
    countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
    const prevLast = lastTimeByDay.get(key);
    if (!prevLast || dt > prevLast) {
      lastTimeByDay.set(key, dt);
    }
  }

  let cursorDay: DateTime = now.startOf("day");
  if (skipWeekends && isWeekend(cursorDay)) {
    cursorDay = advanceDay(cursorDay, skipWeekends);
  }

  const results: string[] = [];

  for (let i = 0; i < count; i++) {
    let placed = false;

    for (let guard = 0; guard < 3650; guard++) {
      if (skipWeekends && isWeekend(cursorDay)) {
        cursorDay = advanceDay(cursorDay, skipWeekends);
        continue;
      }

      const dayKey = cursorDay.toFormat("yyyy-MM-dd");
      const used = countByDay.get(dayKey) ?? 0;

      if (used >= dailyLimit) {
        cursorDay = advanceDay(cursorDay, skipWeekends);
        continue;
      }

      const windowStart = cursorDay.set({
        hour: startHour,
        minute: 0,
        second: 0,
        millisecond: 0,
      });
      const windowEnd = getDayWindowEnd(cursorDay, endHour);
      const lastOnDay = lastTimeByDay.get(dayKey);

      let candidate: DateTime;
      if (lastOnDay) {
        const anchor = lastOnDay > now ? lastOnDay : now;
        const base = anchor < windowStart ? windowStart : anchor;
        candidate = base.plus({ minutes: randomIntInclusive(minGap, maxGap) });
      } else if (now > windowStart) {
        candidate = now.plus({ minutes: randomIntInclusive(minGap, maxGap) });
      } else {
        candidate = windowStart.plus({ minutes: randomIntInclusive(0, 15) });
      }

      if (candidate >= windowEnd) {
        cursorDay = advanceDay(cursorDay, skipWeekends);
        continue;
      }

      countByDay.set(dayKey, used + 1);
      lastTimeByDay.set(dayKey, candidate);
      const utcIso = candidate.toUTC().toISO();
      if (utcIso) {
        results.push(utcIso);
      }
      placed = true;
      break;
    }

    if (!placed) {
      break;
    }
  }

  return results;
}

/**
 * Returns the UTC ISO start/end boundaries for "today" in the given IANA timezone.
 */
export function getLocalDayKey(iso: string, timezone: string): string {
  const dt = DateTime.fromISO(iso, { zone: "utc" }).setZone(timezone || "UTC");
  return dt.isValid ? dt.toFormat("yyyy-MM-dd") : "";
}

export function getTodayKeyInZone(timezone: string, nowIso?: string): string {
  const now = nowIso
    ? DateTime.fromISO(nowIso, { zone: "utc" }).setZone(timezone || "UTC")
    : DateTime.now().setZone(timezone || "UTC");
  return now.isValid ? now.toFormat("yyyy-MM-dd") : DateTime.now().toFormat("yyyy-MM-dd");
}
