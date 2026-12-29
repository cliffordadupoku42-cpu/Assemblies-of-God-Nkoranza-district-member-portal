-- Nkoranza District department management: apply once after the existing portal migrations.
-- Adds department assignment, department-head directory, department member visibility,
-- and department-targeted announcements. District Administrator retains full control.

alter table public.profiles
  add column if not exists department text,
  add column if not exists is_department_head boolean not null default false;

alter table public.announcements
  add column if not exists department text;

-- Expand the audience constraint without dropping existing announcement data.
alter table public.announcements drop constraint if exists announcements_audience_check;
alter table public.announcements
  add constraint announcements_audience_check
  check (audience in ('all','regional','department'));

create or replace function public.is_my_department_head(target_department text)
returns boolean
language sql stable security definer set search_path=public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.is_department_head = true
      and p.department is not null
      and p.department = target_department
  );
$$;

-- Department heads may read member profiles assigned to their own department only.
drop policy if exists "department heads view department members" on public.profiles;
create policy "department heads view department members"
on public.profiles for select to authenticated
using (public.is_my_department_head(department));

-- Department-targeted announcements are visible to members assigned to that department.
drop policy if exists "read published department announcements" on public.announcements;
create policy "read published department announcements"
on public.announcements for select to authenticated
using (
  published = true
  and audience = 'department'
  and department is not null
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.department = announcements.department
  )
);

-- The existing District Administrator-only announcement management policy remains in force.

-- Ensure newly created accounts inherit the department selected on their approved application.
create or replace function public.sync_portal_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, phone, church_name, region, department)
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
    (select a.region from public.applications a where lower(a.email)=lower(new.email) and a.status='approved' order by a.created_at desc limit 1),
    (select a.department from public.applications a where lower(a.email)=lower(new.email) and a.status='approved' order by a.created_at desc limit 1)
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
        phone = coalesce(public.profiles.phone, excluded.phone),
        church_name = coalesce(public.profiles.church_name, excluded.church_name),
        region = coalesce(public.profiles.region, excluded.region),
        department = coalesce(public.profiles.department, excluded.department);
  return new;
end;
$$;
