-- Pagamenti di giornate tra soci.
-- Ogni socio decide liberamente quante giornate pagare a chi (di solito ad Ale):
-- qui si registra il pagamento, l'app somma e mostra quanto ha dato/ricevuto ciascuno.

-- chi è socio (compare nella pagina "Soci")
alter table public.cantiere_persone add column if not exists socio boolean not null default false;

-- impostazioni generali (chiave -> valore); per ora solo il valore della giornata tra soci
create table if not exists public.cantiere_impostazioni (
  chiave     text primary key,
  valore     jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.cantiere_impostazioni enable row level security;
create policy "impostazioni: lettura membri" on public.cantiere_impostazioni
  for select to authenticated using (public.cantiere_puo_leggere());
create policy "impostazioni: scrittura admin" on public.cantiere_impostazioni
  for all to authenticated using (public.cantiere_is_admin()) with check (public.cantiere_is_admin());

insert into public.cantiere_impostazioni (chiave, valore) values ('valore_giornata_soci', '0')
on conflict (chiave) do nothing;

-- registro dei pagamenti: il valore della giornata è salvato su ogni riga,
-- così cambiare la cifra in futuro non altera i pagamenti già fatti
create table if not exists public.cantiere_pagamenti_soci (
  id               uuid primary key default gen_random_uuid(),
  data             date not null,
  da_persona_id    uuid not null references public.cantiere_persone(id),
  a_persona_id     uuid not null references public.cantiere_persone(id),
  giornate         numeric(6,2) not null check (giornate > 0 and giornate * 2 = floor(giornate * 2)),
  valore_giornata  numeric(10,2) not null check (valore_giornata >= 0),
  note             text,
  creato_da        text default public.cantiere_email(),
  created_at       timestamptz not null default now(),
  constraint pagamento_tra_persone_diverse check (da_persona_id <> a_persona_id)
);
alter table public.cantiere_pagamenti_soci enable row level security;
create policy "pagamenti: lettura membri" on public.cantiere_pagamenti_soci
  for select to authenticated using (public.cantiere_puo_leggere());
create policy "pagamenti: inserimento editor" on public.cantiere_pagamenti_soci
  for insert to authenticated with check (public.cantiere_puo_scrivere());
create policy "pagamenti: modifica editor" on public.cantiere_pagamenti_soci
  for update to authenticated using (public.cantiere_puo_scrivere()) with check (public.cantiere_puo_scrivere());
create policy "pagamenti: cancellazione editor" on public.cantiere_pagamenti_soci
  for delete to authenticated using (public.cantiere_puo_scrivere());

-- i tre soci attuali
update public.cantiere_persone set socio = true where nome in ('Ale', 'Oliviero', 'Davide');
