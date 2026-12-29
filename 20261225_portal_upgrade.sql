-- Assemblies of God Ghana Media Team Portal: additive upgrade migration
-- Apply this ONCE after the original schema.sql has been applied.
-- This migration preserves existing tables and removes only broad application UPDATE policies
-- so only the National Administrator can approve/reject applications.

alter table public.profiles
  add column if not exists email text,
  add column if not exists district_scope text;

alter table public.applications
  add column if not exists district text;

-- Keep profile email in sync when a user signs up or changes email.
create or replace function public.sync_portal_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, phone, church_name, region)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data->>'full_name',''),
      (select a.full_name from public.applications a where lower(a.email)=lower(new.email) and a.status='approved' order by a.created_at desc limit 1),
      ''
    ),
    new.email,
    coalesce(new.phone, (select a.phone from public.applications a where lower(a.email)=lower(new.email) and a.status='approved' order by a.created_at desc limit 1)),
    (select a.church_name from public.applications a where lower(a.email)=lower(new.email) and a.status='approved' order by a.created_at desc limit 1),
    (select a.region from public.applications a where lower(a.email)=lower(new.email) and a.status='approved' order by a.created_at desc limit 1)
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
        phone = coalesce(public.profiles.phone, excluded.phone),
        church_name = coalesce(public.profiles.church_name, excluded.church_name),
        region = coalesce(public.profiles.region, excluded.region);
  return new;
end;
$$;

update public.profiles p
set email = u.email
from auth.users u
where p.id = u.id and (p.email is null or p.email = '');

drop trigger if exists on_auth_user_created_portal_profile on auth.users;
create trigger on_auth_user_created_portal_profile
after insert or update of email, phone, raw_user_meta_data on auth.users
for each row execute procedure public.sync_portal_profile_from_auth();

-- Prevent a member or executive from changing their own role or administrative scope.
-- Trusted SQL Editor bootstrap statements (where auth.uid() is null) remain possible.
create or replace function public.protect_portal_role_and_scope()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and public.my_role() is distinct from 'national_admin'::public.portal_role
     and (
       new.role is distinct from old.role
       or new.church_scope is distinct from old.church_scope
       or new.region_scope is distinct from old.region_scope
       or new.district_scope is distinct from old.district_scope
     ) then
    raise exception 'Only the National Administrator can change portal roles or executive scope.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_portal_role_and_scope on public.profiles;
create trigger protect_portal_role_and_scope
before update on public.profiles
for each row execute procedure public.protect_portal_role_and_scope();

-- Remove all existing UPDATE/ALL policies on applications, including earlier scoped-executive
-- policies. This is required because permissive PostgreSQL policies are OR-combined.
do $$
declare policy_row record;
begin
  for policy_row in
    select policyname
    from pg_policies
    where schemaname='public' and tablename='applications'
      and cmd in ('UPDATE','ALL')
  loop
    execute format('drop policy if exists %I on public.applications', policy_row.policyname);
  end loop;
end $$;

create policy "national admin alone reviews applications"
on public.applications for update to authenticated
using (public.my_role() = 'national_admin')
with check (public.my_role() = 'national_admin');

-- Administrative profile updates; the trigger above protects role/scope fields.
drop policy if exists "national admin manages profiles" on public.profiles;
create policy "national admin manages profiles"
on public.profiles for update to authenticated
using (public.my_role() = 'national_admin')
with check (public.my_role() = 'national_admin');

-- Digital membership cards are issued only through the admin RPC below.
create table if not exists public.membership_cards (
  user_id uuid primary key references auth.users(id) on delete cascade,
  card_number text not null unique,
  issued_at timestamptz not null default now(),
  expires_at date,
  active boolean not null default true
);
alter table public.membership_cards enable row level security;
drop policy if exists "members view own membership card" on public.membership_cards;
create policy "members view own membership card"
on public.membership_cards for select to authenticated
using (user_id = auth.uid() or public.my_role() = 'national_admin');
drop policy if exists "national admin manages membership cards" on public.membership_cards;
create policy "national admin manages membership cards"
on public.membership_cards for all to authenticated
using (public.my_role() = 'national_admin')
with check (public.my_role() = 'national_admin');

create or replace function public.admin_issue_membership_card(applicant_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_user uuid;
  card_row public.membership_cards;
begin
  if auth.uid() is null or public.my_role() <> 'national_admin' then
    raise exception 'Only the National Administrator can issue membership cards.';
  end if;

  if not exists (
    select 1 from public.applications a
    where lower(a.email) = lower(applicant_email) and a.status = 'approved'
  ) then
    raise exception 'No approved membership application matches this email.';
  end if;

  select u.id into target_user
  from auth.users u
  where lower(u.email) = lower(applicant_email)
  limit 1;

  if target_user is null then
    raise exception 'The approved applicant must create or receive their member account first.';
  end if;

  if not exists (select 1 from public.profiles p where p.id=target_user and p.role='member') then
    raise exception 'A member profile is required before a card can be issued.';
  end if;

  insert into public.membership_cards(user_id, card_number)
  values (target_user, 'AGMT-' || to_char(now(),'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)))
  on conflict (user_id) do update set active = true
  returning * into card_row;

  return jsonb_build_object(
    'card_number', card_row.card_number,
    'issued_at', card_row.issued_at,
    'active', card_row.active
  );
end;
$$;
revoke all on function public.admin_issue_membership_card(text) from public;
grant execute on function public.admin_issue_membership_card(text) to authenticated;

-- Regional / district / church structure.
create table if not exists public.org_units (
  id uuid primary key default gen_random_uuid(),
  region text not null,
  district text not null,
  church_name text not null,
  executive_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(region, district, church_name)
);
alter table public.org_units enable row level security;
drop policy if exists "authenticated users view organization units" on public.org_units;
create policy "authenticated users view organization units"
on public.org_units for select to authenticated using (true);
drop policy if exists "national admin manages organization units" on public.org_units;
create policy "national admin manages organization units"
on public.org_units for all to authenticated
using (public.my_role() = 'national_admin')
with check (public.my_role() = 'national_admin');

-- Published training resources can be read publicly; only national admin can manage them.
create table if not exists public.training_resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  category text not null default 'Training',
  resource_url text,
  published boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.training_resources enable row level security;
drop policy if exists "read published training resources" on public.training_resources;
create policy "read published training resources"
on public.training_resources for select to anon, authenticated
using (published = true or public.my_role() = 'national_admin');
drop policy if exists "national admin manages training resources" on public.training_resources;
create policy "national admin manages training resources"
on public.training_resources for all to authenticated
using (public.my_role() = 'national_admin')
with check (public.my_role() = 'national_admin');

-- National and regional announcements.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  audience text not null default 'all' check (audience in ('all','regional')),
  region text,
  published boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "read published relevant announcements" on public.announcements;
create policy "read published relevant announcements"
on public.announcements for select to anon, authenticated
using (
  (published = true and audience = 'all')
  or (published = true and audience = 'regional' and auth.uid() is not null
      and (
        exists(select 1 from public.profiles p where p.id=auth.uid() and coalesce(p.region_scope,p.region)=announcements.region)
        or exists(select 1 from auth.users u join public.applications a on lower(a.email)=lower(u.email)
                  where u.id=auth.uid() and a.status='approved' and a.region=announcements.region)
      ))
  or public.my_role() = 'national_admin'
);
drop policy if exists "national admin manages announcements" on public.announcements;
create policy "national admin manages announcements"
on public.announcements for all to authenticated
using (public.my_role() = 'national_admin')
with check (public.my_role() = 'national_admin');

-- Allow only the National Administrator to maintain the public executive directory.
drop policy if exists "national admin manages executive directory" on public.executive_directory;
create policy "national admin manages executive directory"
on public.executive_directory for all to authenticated
using (public.my_role() = 'national_admin')
with check (public.my_role() = 'national_admin');

-- Important: the original schema must already have enabled RLS on profiles, applications,
-- support_tickets, ticket_messages and executive_directory. Do not rerun schema.sql on a live DB.
