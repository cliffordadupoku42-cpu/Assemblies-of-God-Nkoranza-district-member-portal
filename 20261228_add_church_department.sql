-- Add church department to membership applications. Run once in Supabase SQL Editor.
alter table public.applications
  add column if not exists department text;

-- Existing applications remain valid; department is required only by the updated website form.
