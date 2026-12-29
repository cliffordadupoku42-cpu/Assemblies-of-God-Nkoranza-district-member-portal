-- Run in Supabase SQL Editor. Review policies before production use.
create extension if not exists pgcrypto;
create type public.portal_role as enum ('member','executive','national_admin');
create type public.application_status as enum ('pending','approved','rejected');
create type public.ticket_status as enum ('submitted','in_progress','awaiting_member','resolved');

create table public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default '',
 phone text,
 church_name text,
 region text,
 role public.portal_role not null default 'member',
 church_scope text,
 region_scope text,
 created_at timestamptz not null default now()
);
create table public.applications(
 id uuid primary key default gen_random_uuid(),
 full_name text not null,email text not null,phone text not null,
 church_name text not null,region text not null,media_area text not null,
 motivation text not null,status public.application_status not null default 'pending',
 reviewed_by uuid references auth.users(id),created_at timestamptz not null default now()
);
create table public.support_tickets(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references auth.users(id),
 category text not null,subject text not null,message text not null,
 status public.ticket_status not null default 'submitted',
 church_name text,region text,
 assigned_to uuid references auth.users(id),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.ticket_messages(
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references public.support_tickets(id) on delete cascade,
 sender_id uuid not null references auth.users(id),
 message text not null,created_at timestamptz not null default now()
);
create table public.executive_directory(
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null,official_title text,church_name text,region text,
 created_at timestamptz not null default now()
);
create or replace function public.my_role() returns public.portal_role
language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() $$;
create or replace function public.can_manage_church(target_church text,target_region text)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles p where p.id=auth.uid() and
 (p.role='national_admin' or (p.role='executive' and
 ((p.church_scope is not null and p.church_scope=target_church) or
 (p.region_scope is not null and p.region_scope=target_region)))) $$;

alter table public.profiles enable row level security;
alter table public.applications enable row level security;
alter table public.support_tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.executive_directory enable row level security;

create policy "profile self or national admin" on public.profiles for select to authenticated
using (id=auth.uid() or public.my_role()='national_admin');
create policy "member profile self update" on public.profiles for update to authenticated
using (id=auth.uid()) with check (id=auth.uid() and role=public.my_role());
create policy "submit applications" on public.applications for insert to anon,authenticated with check (status='pending');
create policy "review applications in scope" on public.applications for select to authenticated
using (public.can_manage_church(church_name,region));
create policy "update applications in scope" on public.applications for update to authenticated
using (public.can_manage_church(church_name,region))
with check (public.can_manage_church(church_name,region));
create policy "member sees own tickets" on public.support_tickets for select to authenticated
using (member_id=auth.uid() or public.can_manage_church(church_name,region));
create policy "member creates own ticket" on public.support_tickets for insert to authenticated
with check (member_id=auth.uid() and status='submitted');
create policy "scoped executives update tickets" on public.support_tickets for update to authenticated
using (public.can_manage_church(church_name,region))
with check (public.can_manage_church(church_name,region));
create policy "ticket participants read messages" on public.ticket_messages for select to authenticated
using (exists(select 1 from public.support_tickets t where t.id=ticket_id and
 (t.member_id=auth.uid() or public.can_manage_church(t.church_name,t.region))));
create policy "ticket participants add messages" on public.ticket_messages for insert to authenticated
with check (sender_id=auth.uid() and exists(select 1 from public.support_tickets t where t.id=ticket_id and
 (t.member_id=auth.uid() or public.can_manage_church(t.church_name,t.region))));
create policy "executive directory visible to executives" on public.executive_directory for select to authenticated
using (public.my_role() in ('executive','national_admin'));

-- IMPORTANT ADMIN BOOTSTRAP:
-- Create the first account through Supabase Auth, then run a one-time SQL update
-- from the Supabase SQL Editor (trusted project owner only):
-- update public.profiles set role='national_admin' where id='AUTH_USER_UUID';
-- Add approved executives only after personal approval and confirmation of their official email.
-- Set role='executive', church_scope and/or region_scope on their profile.
-- Do not expose service-role keys in browser code.
