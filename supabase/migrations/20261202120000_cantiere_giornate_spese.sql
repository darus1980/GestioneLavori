-- =============================================================================
-- Cantiere via Archinti 36 (Lodi) - giornate in cantiere e spese
-- Tabelle nuove con prefisso "cantiere_": NON modifica le tabelle già esistenti.
-- =============================================================================

-- --- Membri autorizzati -------------------------------------------------------
create table if not exists public.cantiere_membri (
  email      text primary key check (email = lower(email)),
  ruolo      text not null check (ruolo in ('admin', 'editor', 'lettore')),
  nome       text,
  created_at timestamptz not null default now()
);
comment on table public.cantiere_membri is
  'Chi può usare l''app. admin: tutto (approva correzioni, tariffe, membri); editor: carica e modifica; lettore: sola lettura.';

create or replace function public.cantiere_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.cantiere_ruolo() returns text
language sql stable security definer set search_path = public as $$
  select ruolo from public.cantiere_membri where email = public.cantiere_email()
$$;

create or replace function public.cantiere_puo_leggere() returns boolean
language sql stable as $$ select public.cantiere_ruolo() is not null $$;

create or replace function public.cantiere_puo_scrivere() returns boolean
language sql stable as $$ select coalesce(public.cantiere_ruolo() in ('admin', 'editor'), false) $$;

create or replace function public.cantiere_is_admin() returns boolean
language sql stable as $$ select coalesce(public.cantiere_ruolo() = 'admin', false) $$;

-- --- Persone (anagrafica e tariffe) ------------------------------------------
create table if not exists public.cantiere_persone (
  id                  uuid primary key default gen_random_uuid(),
  nome                text not null unique,
  alias               text[] not null default '{}',
  tariffa_giornaliera numeric(10, 2) not null default 0 check (tariffa_giornaliera >= 0),
  gruppo              boolean not null default false,
  attiva              boolean not null default true,
  note                text,
  created_at          timestamptz not null default now()
);
comment on column public.cantiere_persone.alias is 'Nomi alternativi (minuscolo, senza accenti) con cui la persona compare nei file.';
comment on column public.cantiere_persone.tariffa_giornaliera is 'Costo di una giornata intera in euro (mezza giornata = metà).';

-- --- File mensili importati ---------------------------------------------------
create table if not exists public.cantiere_importazioni (
  id              uuid primary key default gen_random_uuid(),
  mese            date not null unique check (mese = date_trunc('month', mese)::date),
  nome_file       text,
  file_path       text,
  testo_originale text,
  totali_scritti  jsonb,
  caricato_da     text default public.cantiere_email(),
  created_at      timestamptz not null default now()
);

-- --- Giornate in cantiere -----------------------------------------------------
create table if not exists public.cantiere_giornate (
  id              uuid primary key default gen_random_uuid(),
  importazione_id uuid references public.cantiere_importazioni (id) on delete cascade,
  mese            date not null check (mese = date_trunc('month', mese)::date),
  data            date not null,
  persona_id      uuid references public.cantiere_persone (id) on delete set null,
  nome_originale  text,
  quantita        numeric(4, 2) not null check (quantita > 0),
  riga_originale  text,
  note            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists cantiere_giornate_mese_idx on public.cantiere_giornate (mese);
create index if not exists cantiere_giornate_persona_data_idx on public.cantiere_giornate (persona_id, data);
create index if not exists cantiere_giornate_importazione_idx on public.cantiere_giornate (importazione_id);
comment on column public.cantiere_giornate.mese is 'Mese del conteggio in cui la giornata è stata rendicontata.';

-- --- Spese --------------------------------------------------------------------
create table if not exists public.cantiere_spese (
  id              uuid primary key default gen_random_uuid(),
  importazione_id uuid references public.cantiere_importazioni (id) on delete cascade,
  mese            date not null check (mese = date_trunc('month', mese)::date),
  data            date,
  descrizione     text not null,
  importo         numeric(12, 2) not null,
  categoria       text,
  riga_originale  text,
  note            text,
  created_at      timestamptz not null default now()
);
create index if not exists cantiere_spese_mese_idx on public.cantiere_spese (mese);
create index if not exists cantiere_spese_importazione_idx on public.cantiere_spese (importazione_id);

-- --- Anomalie / correzioni da approvare --------------------------------------
create table if not exists public.cantiere_anomalie (
  id              uuid primary key default gen_random_uuid(),
  importazione_id uuid references public.cantiere_importazioni (id) on delete cascade,
  tipo            text not null,
  gravita         text not null default 'avviso' check (gravita in ('info', 'avviso', 'errore')),
  messaggio       text not null,
  riga_originale  text,
  proposta        jsonb not null default '{"azione":"nessuna"}',
  stato           text not null default 'aperta' check (stato in ('aperta', 'approvata', 'ignorata', 'superata')),
  risolta_da      text,
  risolta_il      timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists cantiere_anomalie_importazione_idx on public.cantiere_anomalie (importazione_id);
create index if not exists cantiere_anomalie_stato_idx on public.cantiere_anomalie (stato);

-- --- Row Level Security -------------------------------------------------------
alter table public.cantiere_membri       enable row level security;
alter table public.cantiere_persone      enable row level security;
alter table public.cantiere_importazioni enable row level security;
alter table public.cantiere_giornate     enable row level security;
alter table public.cantiere_spese        enable row level security;
alter table public.cantiere_anomalie     enable row level security;

create policy "membri: leggo me stesso o sono admin" on public.cantiere_membri
  for select to authenticated using (email = public.cantiere_email() or public.cantiere_is_admin());
create policy "membri: gestione admin" on public.cantiere_membri
  for all to authenticated using (public.cantiere_is_admin()) with check (public.cantiere_is_admin());

create policy "persone: lettura membri" on public.cantiere_persone
  for select to authenticated using (public.cantiere_puo_leggere());
create policy "persone: gestione admin" on public.cantiere_persone
  for all to authenticated using (public.cantiere_is_admin()) with check (public.cantiere_is_admin());

create policy "importazioni: lettura membri" on public.cantiere_importazioni
  for select to authenticated using (public.cantiere_puo_leggere());
create policy "importazioni: scrittura editor" on public.cantiere_importazioni
  for all to authenticated using (public.cantiere_puo_scrivere()) with check (public.cantiere_puo_scrivere());

create policy "giornate: lettura membri" on public.cantiere_giornate
  for select to authenticated using (public.cantiere_puo_leggere());
create policy "giornate: scrittura editor" on public.cantiere_giornate
  for all to authenticated using (public.cantiere_puo_scrivere()) with check (public.cantiere_puo_scrivere());

create policy "spese: lettura membri" on public.cantiere_spese
  for select to authenticated using (public.cantiere_puo_leggere());
create policy "spese: scrittura editor" on public.cantiere_spese
  for all to authenticated using (public.cantiere_puo_scrivere()) with check (public.cantiere_puo_scrivere());

create policy "anomalie: lettura membri" on public.cantiere_anomalie
  for select to authenticated using (public.cantiere_puo_leggere());
create policy "anomalie: inserimento editor" on public.cantiere_anomalie
  for insert to authenticated with check (public.cantiere_puo_scrivere());
create policy "anomalie: gestione admin" on public.cantiere_anomalie
  for update to authenticated using (public.cantiere_is_admin()) with check (public.cantiere_is_admin());
create policy "anomalie: cancellazione admin" on public.cantiere_anomalie
  for delete to authenticated using (public.cantiere_is_admin());

-- --- Importazione atomica di un mese ------------------------------------------
-- p: { mese, nome_file, file_path, testo_originale, totali_scritti,
--      giornate: [{key, data, persona_id, nome_originale, quantita, riga_originale, note}],
--      spese:    [{descrizione, importo, categoria, riga_originale, data}],
--      anomalie: [{tipo, gravita, messaggio, riga_originale, proposta:{azione, giornate:[key...], ...}}] }
create or replace function public.cantiere_importa(p jsonb, p_sostituisci boolean default false)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v_mese  date := (p ->> 'mese')::date;
  v_id    uuid;
  v_gid   uuid;
  v_map   jsonb := '{}';
  g       jsonb;
  an      jsonb;
  pr      jsonb;
  v_anom  jsonb := '{}';
  v_aid   uuid;
begin
  if not public.cantiere_puo_scrivere() then
    raise exception 'Non hai i permessi per importare dati' using errcode = '42501';
  end if;
  if v_mese is null or v_mese <> date_trunc('month', v_mese)::date then
    raise exception 'Mese non valido';
  end if;
  if exists (select 1 from public.cantiere_importazioni where mese = v_mese) then
    if not p_sostituisci then
      raise exception 'ESISTE_GIA: il conteggio di questo mese è già stato importato' using errcode = 'P0001';
    end if;
    delete from public.cantiere_importazioni where mese = v_mese;
  end if;

  insert into public.cantiere_importazioni (mese, nome_file, file_path, testo_originale, totali_scritti)
  values (v_mese, p ->> 'nome_file', p ->> 'file_path', p ->> 'testo_originale', p -> 'totali_scritti')
  returning id into v_id;

  for g in select * from jsonb_array_elements(coalesce(p -> 'giornate', '[]'::jsonb)) loop
    insert into public.cantiere_giornate (importazione_id, mese, data, persona_id, nome_originale, quantita, riga_originale, note)
    values (v_id, v_mese, (g ->> 'data')::date, nullif(g ->> 'persona_id', '')::uuid, g ->> 'nome_originale',
            (g ->> 'quantita')::numeric, g ->> 'riga_originale', nullif(g ->> 'note', ''))
    returning id into v_gid;
    v_map := v_map || jsonb_build_object(g ->> 'key', v_gid);
  end loop;

  insert into public.cantiere_spese (importazione_id, mese, data, descrizione, importo, categoria, riga_originale)
  select v_id, v_mese, nullif(s ->> 'data', '')::date, s ->> 'descrizione', (s ->> 'importo')::numeric, s ->> 'categoria', s ->> 'riga_originale'
  from jsonb_array_elements(coalesce(p -> 'spese', '[]'::jsonb)) s;

  for an in select * from jsonb_array_elements(coalesce(p -> 'anomalie', '[]'::jsonb)) loop
    pr := coalesce(an -> 'proposta', '{"azione":"nessuna"}'::jsonb);
    if pr ? 'giornate' then
      pr := (pr - 'giornate') || jsonb_build_object('giornata_ids',
              (select coalesce(jsonb_agg(v_map -> k), '[]'::jsonb) from jsonb_array_elements_text(pr -> 'giornate') k));
    end if;
    insert into public.cantiere_anomalie (importazione_id, tipo, gravita, messaggio, riga_originale, proposta)
    values (v_id, an ->> 'tipo', coalesce(an ->> 'gravita', 'avviso'), an ->> 'messaggio', an ->> 'riga_originale', pr)
    returning id into v_aid;
    if an ? 'key' then v_anom := v_anom || jsonb_build_object(an ->> 'key', v_aid); end if;
  end loop;

  return jsonb_build_object('importazione_id', v_id, 'giornate', v_map, 'anomalie', v_anom);
end;
$$;

-- --- Approvazione di una correzione -------------------------------------------
-- p_proposta (facoltativa) sostituisce la proposta salvata, es. per scegliere la persona.
create or replace function public.cantiere_approva_anomalia(p_id uuid, p_proposta jsonb default null)
returns void language plpgsql security invoker set search_path = public as $$
declare
  a         public.cantiere_anomalie;
  pr        jsonb;
  ids       uuid[];
  v_persona uuid;
  v_norm    text;
  v_nuovo   text;
begin
  if not public.cantiere_is_admin() then
    raise exception 'Solo un amministratore può approvare le correzioni' using errcode = '42501';
  end if;
  select * into a from public.cantiere_anomalie where id = p_id for update;
  if not found then raise exception 'Segnalazione non trovata'; end if;
  if a.stato <> 'aperta' then raise exception 'Segnalazione già gestita'; end if;

  pr  := coalesce(p_proposta, a.proposta, '{"azione":"nessuna"}'::jsonb);
  if p_proposta is not null and not (p_proposta ? 'giornata_ids') then
    pr := pr || jsonb_build_object('giornata_ids', coalesce(a.proposta -> 'giornata_ids', '[]'::jsonb));
  end if;
  ids := array(select x::uuid from jsonb_array_elements_text(coalesce(pr -> 'giornata_ids', '[]'::jsonb)) x);

  case coalesce(pr ->> 'azione', 'nessuna')
    when 'cambia_data' then
      update public.cantiere_giornate set data = (pr ->> 'nuova_data')::date, updated_at = now() where id = any (ids);
      -- i duplicati segnalati sulle stesse righe non sono più validi
      update public.cantiere_anomalie
         set stato = 'superata', risolta_da = public.cantiere_email(), risolta_il = now()
       where stato = 'aperta' and tipo = 'duplicato' and id <> p_id
         and proposta -> 'giornata_ids' ?| array(select x::text from unnest(ids) x);

    when 'rimuovi_giornate' then
      delete from public.cantiere_giornate where id = any (ids);

    when 'associa_persona' then
      v_persona := nullif(pr ->> 'persona_id', '')::uuid;
      v_norm    := nullif(lower(trim(pr ->> 'nome_norm')), '');
      if v_persona is null then
        v_nuovo := nullif(trim(pr ->> 'nuova_persona'), '');
        if v_nuovo is null then raise exception 'Indica a quale persona associare il nome'; end if;
        insert into public.cantiere_persone (nome, alias) values (v_nuovo, case when v_norm is null then '{}' else array[v_norm] end)
        on conflict (nome) do update set nome = excluded.nome
        returning id into v_persona;
      end if;
      if v_norm is not null then
        update public.cantiere_persone set alias = array_append(alias, v_norm)
         where id = v_persona and not (v_norm = any (alias));
        -- stesso nome sconosciuto in altre righe ancora aperte: risolto insieme
        update public.cantiere_giornate g set persona_id = v_persona, updated_at = now()
          from public.cantiere_anomalie o
         where o.stato = 'aperta' and o.tipo = 'persona_sconosciuta' and o.id <> p_id
           and lower(o.proposta ->> 'nome_norm') = v_norm
           and g.id in (select x::uuid from jsonb_array_elements_text(o.proposta -> 'giornata_ids') x);
        update public.cantiere_anomalie o
           set stato = 'superata', risolta_da = public.cantiere_email(), risolta_il = now()
         where o.stato = 'aperta' and o.tipo = 'persona_sconosciuta' and o.id <> p_id
           and lower(o.proposta ->> 'nome_norm') = v_norm;
      end if;
      update public.cantiere_giornate set persona_id = v_persona, updated_at = now() where id = any (ids);
      pr := pr || jsonb_build_object('persona_id', v_persona);

    when 'nessuna' then
      null; -- presa visione

    else
      raise exception 'Azione sconosciuta: %', pr ->> 'azione';
  end case;

  update public.cantiere_anomalie
     set stato = 'approvata', proposta = pr, risolta_da = public.cantiere_email(), risolta_il = now()
   where id = p_id;
end;
$$;

revoke all on function public.cantiere_importa(jsonb, boolean) from public, anon;
revoke all on function public.cantiere_approva_anomalia(uuid, jsonb) from public, anon;
grant execute on function public.cantiere_importa(jsonb, boolean) to authenticated;
grant execute on function public.cantiere_approva_anomalia(uuid, jsonb) to authenticated;
revoke all on function public.cantiere_ruolo() from public, anon;
grant execute on function public.cantiere_ruolo() to authenticated;

-- --- Archivio dei file originali (privato) ------------------------------------
insert into storage.buckets (id, name, public)
values ('cantiere-conteggi', 'cantiere-conteggi', false)
on conflict (id) do nothing;

create policy "cantiere-conteggi: lettura membri" on storage.objects
  for select to authenticated using (bucket_id = 'cantiere-conteggi' and public.cantiere_puo_leggere());
create policy "cantiere-conteggi: caricamento editor" on storage.objects
  for insert to authenticated with check (bucket_id = 'cantiere-conteggi' and public.cantiere_puo_scrivere());
create policy "cantiere-conteggi: aggiornamento editor" on storage.objects
  for update to authenticated using (bucket_id = 'cantiere-conteggi' and public.cantiere_puo_scrivere());
create policy "cantiere-conteggi: cancellazione editor" on storage.objects
  for delete to authenticated using (bucket_id = 'cantiere-conteggi' and public.cantiere_puo_scrivere());

-- --- Persone iniziali (dai conteggi luglio-ottobre 2026) ----------------------
insert into public.cantiere_persone (nome, alias, gruppo) values
  ('Ale',          array['ale', 'alessandro'],      false),
  ('Davide',       array['davide'],                 false),
  ('Franci',       array['fra', 'franci', 'francy'], false),
  ('Mamma e Papà', array['mamma', 'papa'],          true),
  ('Ragazzi',      array['ragazzi', 'ragazzo'],     true),
  ('Besa',         array['besa'],                   false),
  ('Leo',          array['leo'],                    false)
on conflict (nome) do nothing;
