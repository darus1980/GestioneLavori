-- Rinforzo sicurezza: search_path fisso e utenti anonimi esclusi esplicitamente.
create or replace function public.cantiere_email() returns text
language sql stable set search_path = '' as $$
  select case when coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then ''
              else lower(coalesce(auth.jwt() ->> 'email', '')) end
$$;

create or replace function public.cantiere_puo_leggere() returns boolean
language sql stable set search_path = '' as $$ select public.cantiere_ruolo() is not null $$;

create or replace function public.cantiere_puo_scrivere() returns boolean
language sql stable set search_path = '' as $$ select coalesce(public.cantiere_ruolo() in ('admin', 'editor'), false) $$;

create or replace function public.cantiere_is_admin() returns boolean
language sql stable set search_path = '' as $$ select coalesce(public.cantiere_ruolo() = 'admin', false) $$;
