export const LEAD_STATUSES = [
  "new",
  "in_progress",
  "replied",
  "booked",
  "dnc",
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const AUTO_STOP_STATUSES: ReadonlySet<LeadStatus> = new Set([
  "replied",
  "booked",
  "dnc",
]);

export const LEAD_STATUS_META: Record<
  LeadStatus,
  {
    label: string;
    variant: "default" | "secondary" | "outline" | "destructive";
  }
> = {
  new: { label: "New", variant: "outline" },
  in_progress: { label: "In Progress", variant: "secondary" },
  replied: { label: "Replied", variant: "default" },
  booked: { label: "Booked", variant: "default" },
  dnc: { label: "DNC", variant: "destructive" },
};

export const LEAD_STATUS_ITEMS = [
  { label: "New", value: "new" },
  { label: "In Progress", value: "in_progress" },
  { label: "Replied", value: "replied" },
  { label: "Booked", value: "booked" },
  { label: "DNC", value: "dnc" },
] as const;

export const CHANNEL_ITEMS = [
  { label: "All channels", value: "all" },
  { label: "Has WhatsApp", value: "has_whatsapp" },
  { label: "Has LinkedIn", value: "has_linkedin" },
  { label: "Has Email", value: "has_email" },
  { label: "Touched: WhatsApp", value: "touched_whatsapp" },
  { label: "Touched: LinkedIn", value: "touched_linkedin" },
  { label: "Touched: Email", value: "touched_email" },
] as const;

export const COMMON_TIMEZONES = [
  { label: "Asia/Muscat (UTC+4)", value: "Asia/Muscat" },
  { label: "Asia/Kolkata (UTC+5:30)", value: "Asia/Kolkata" },
  { label: "Asia/Dubai (UTC+4)", value: "Asia/Dubai" },
  { label: "Asia/Riyadh (UTC+3)", value: "Asia/Riyadh" },
  { label: "America/New_York (ET)", value: "America/New_York" },
  { label: "America/Chicago (CT)", value: "America/Chicago" },
  { label: "America/Denver (MT)", value: "America/Denver" },
  { label: "America/Los_Angeles (PT)", value: "America/Los_Angeles" },
  { label: "Europe/London (GMT/BST)", value: "Europe/London" },
  { label: "Europe/Berlin (CET)", value: "Europe/Berlin" },
  { label: "Asia/Singapore (SGT)", value: "Asia/Singapore" },
  { label: "Australia/Sydney (AEST)", value: "Australia/Sydney" },
  { label: "UTC", value: "UTC" },
] as const;

export const ANDROID_PACKAGE_OPTIONS = [
  { label: "WhatsApp (com.whatsapp)", value: "com.whatsapp" },
  { label: "WhatsApp Business (com.whatsapp.w4b)", value: "com.whatsapp.w4b" },
  { label: "Android Chooser (chooser)", value: "chooser" },
  { label: "None", value: "none" },
] as const;

export const CSV_TARGET_FIELDS = [
  { key: "skip", label: "Skip column" },
  { key: "full_name", label: "Full Name" },
  { key: "first_name", label: "First Name" },
  { key: "last_name", label: "Last Name" },
  { key: "company", label: "Company" },
  { key: "role", label: "Role / Title" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone / WhatsApp" },
  { key: "linkedin_url", label: "LinkedIn URL" },
  { key: "country_code", label: "Country" },
  { key: "notes", label: "Notes" },
] as const;

export type CsvTargetField = (typeof CSV_TARGET_FIELDS)[number]["key"];
