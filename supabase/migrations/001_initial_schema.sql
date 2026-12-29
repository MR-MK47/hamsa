-- Hamsa Phase 1: Initial Schema & Strict Owner-Only RLS

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  full_name text not null,
  first_name text,
  company text,
  role text,
  email text,
  phone_e164 text,
  linkedin_url text,
  country_code text,
  global_status text not null default 'new'
    check (global_status in ('new', 'in_progress', 'replied', 'booked', 'dnc')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index leads_owner_email_unique
  on public.leads (owner_id, lower(email))
  where email is not null;

create unique index leads_owner_phone_unique
  on public.leads (owner_id, phone_e164)
  where phone_e164 is not null;

create unique index leads_owner_linkedin_unique
  on public.leads (owner_id, linkedin_url)
  where linkedin_url is not null;

create index leads_owner_id_idx on public.leads (owner_id);

create table public.sender_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  channel text not null
    check (channel in ('whatsapp', 'linkedin', 'email')),
  label text not null,
  android_package text,
  color_hex text not null,
  country_prefix text,
  daily_limit int not null default 15,
  timezone text not null,
  window_start_hour int not null default 9,
  window_end_hour int not null default 18,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index sender_accounts_owner_id_idx on public.sender_accounts (owner_id);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  channel text not null
    check (channel in ('whatsapp', 'linkedin')),
  body text not null,
  created_at timestamptz not null default now()
);

create index message_templates_owner_id_idx on public.message_templates (owner_id);

create table public.outreach_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete cascade,
  sender_account_id uuid not null references public.sender_accounts (id) on delete restrict,
  channel text not null
    check (channel in ('whatsapp', 'linkedin')),
  message_body text not null,
  scheduled_for timestamptz not null,
  status text not null default 'queued'
    check (status in ('queued', 'notified', 'sent', 'skipped', 'failed', 'cancelled')),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index outreach_tasks_status_scheduled_for_idx
  on public.outreach_tasks (status, scheduled_for);
create index outreach_tasks_owner_id_idx on public.outreach_tasks (owner_id);
create index outreach_tasks_lead_id_idx on public.outreach_tasks (lead_id);
create index outreach_tasks_sender_account_id_idx on public.outreach_tasks (sender_account_id);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete cascade,
  channel text not null
    check (channel in ('whatsapp', 'linkedin', 'email')),
  event_type text not null,
  payload_text text,
  external_event_id text,
  created_at timestamptz not null default now()
);

create unique index activity_logs_external_event_id_unique
  on public.activity_logs (external_event_id)
  where external_event_id is not null;

create index activity_logs_lead_id_created_at_idx
  on public.activity_logs (lead_id, created_at desc);
create index activity_logs_owner_id_idx on public.activity_logs (owner_id);

-- Auto-update updated_at on leads
create or replace function public.set_leads_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger leads_set_updated_at
  before update on public.leads
  for each row
  execute function public.set_leads_updated_at();

-- Enable Row Level Security on all 5 tables
alter table public.leads enable row level security;
alter table public.sender_accounts enable row level security;
alter table public.message_templates enable row level security;
alter table public.outreach_tasks enable row level security;
alter table public.activity_logs enable row level security;

-- Lock down grants: authenticated users only (guarded by RLS) + service_role
revoke all on public.leads, public.sender_accounts, public.message_templates, public.outreach_tasks, public.activity_logs from anon;
grant select, insert, update, delete on public.leads, public.sender_accounts, public.message_templates, public.outreach_tasks, public.activity_logs to authenticated;

-- Strict owner-only RLS policies: leads
create policy "leads_select_own" on public.leads
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "leads_insert_own" on public.leads
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "leads_update_own" on public.leads
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "leads_delete_own" on public.leads
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Strict owner-only RLS policies: sender_accounts
create policy "sender_accounts_select_own" on public.sender_accounts
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "sender_accounts_insert_own" on public.sender_accounts
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "sender_accounts_update_own" on public.sender_accounts
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "sender_accounts_delete_own" on public.sender_accounts
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Strict owner-only RLS policies: message_templates
create policy "message_templates_select_own" on public.message_templates
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "message_templates_insert_own" on public.message_templates
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "message_templates_update_own" on public.message_templates
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "message_templates_delete_own" on public.message_templates
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Strict owner-only RLS policies: outreach_tasks
create policy "outreach_tasks_select_own" on public.outreach_tasks
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "outreach_tasks_insert_own" on public.outreach_tasks
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "outreach_tasks_update_own" on public.outreach_tasks
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "outreach_tasks_delete_own" on public.outreach_tasks
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Strict owner-only RLS policies: activity_logs
create policy "activity_logs_select_own" on public.activity_logs
  for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "activity_logs_insert_own" on public.activity_logs
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "activity_logs_update_own" on public.activity_logs
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "activity_logs_delete_own" on public.activity_logs
  for delete to authenticated
  using ((select auth.uid()) = owner_id);
