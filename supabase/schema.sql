-- Techzify contact enquiries. Run in Supabase: SQL Editor > New query > Run.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'submission_status') then
    create type public.submission_status as enum ('New', 'Contacted', 'In Progress', 'Closed');
  end if;
end $$;

create table if not exists public.contact_submissions (
  id                 uuid primary key default gen_random_uuid(),
  full_name          text not null check (char_length(full_name) between 2 and 100),
  business_email     text not null check (char_length(business_email) <= 254),
  phone_number       text not null check (char_length(phone_number) <= 30),
  company_name       text not null check (char_length(company_name) between 2 and 120),
  service_interested text not null,
  message            text not null check (char_length(message) between 10 and 4000),
  status             public.submission_status not null default 'New',
  email_sent         boolean not null default false,
  ip_hash            text,
  created_at         timestamptz not null default now()
);

create index if not exists contact_submissions_created_at_idx
  on public.contact_submissions (created_at desc);
create index if not exists contact_submissions_ip_hash_idx
  on public.contact_submissions (ip_hash, created_at desc);

-- Lock the table down: with RLS enabled and no policies, the public anon and
-- authenticated roles cannot read or write. Only the server-side service-role
-- key (which bypasses RLS) used by /api/contact can access it.
alter table public.contact_submissions enable row level security;
revoke all on public.contact_submissions from anon, authenticated;
