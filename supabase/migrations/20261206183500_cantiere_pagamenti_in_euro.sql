-- Pagamenti tra soci registrati direttamente in euro (chi, a chi, quanto).
-- Le vecchie colonne giornate/valore_giornata restano ma diventano facoltative e non sono più usate dall'app.
alter table public.cantiere_pagamenti_soci add column if not exists importo numeric(10,2);
alter table public.cantiere_pagamenti_soci alter column giornate drop not null;
alter table public.cantiere_pagamenti_soci alter column valore_giornata drop not null;
alter table public.cantiere_pagamenti_soci alter column importo set not null;
alter table public.cantiere_pagamenti_soci add constraint cantiere_pagamenti_soci_importo_positivo check (importo > 0);
