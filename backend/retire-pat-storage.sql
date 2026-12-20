-- Upgrade from a deployment that stored encrypted personal access tokens.
-- First revoke old tokens at GitHub. Run as the table owner after upgrading
-- the editor. This script removes client access and keeps existing rows intact.
begin;
do $$
begin
  if to_regclass('public.github_pat') is not null then
    alter table public.github_pat enable row level security;
    revoke all privileges on table public.github_pat from public, anon, authenticated;
    drop policy if exists personal_tokens on public.github_pat;
  end if;
end
$$;
commit;
