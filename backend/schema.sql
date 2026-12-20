-- For a fresh Supabase project. Existing installations should compare their
-- tables and policies before migrating. Do not drop existing data.
begin;

create table public.github_pat (
  user_id uuid primary key references auth.users(id) on delete cascade,
  user_pat text not null
);

create table public.workflows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  repo_name text not null,
  trigger_event text not null,
  elements jsonb not null default '[]'::jsonb check (jsonb_typeof(elements) = 'array'),
  is_editing boolean not null default false,
  is_notification_stopped boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index workflows_by_owner on public.workflows(user_id, updated_at desc);

create function public.workflow_set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger workflow_modified before update on public.workflows
  for each row execute function public.workflow_set_updated_at();

alter table public.github_pat enable row level security;
alter table public.workflows enable row level security;
revoke all on public.github_pat, public.workflows from public, anon, authenticated;
grant select, insert, update, delete on public.github_pat, public.workflows to authenticated;
grant select on public.workflows to service_role;

create policy personal_tokens on public.github_pat for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy personal_workflows on public.workflows for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

commit;
