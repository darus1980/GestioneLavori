# Cantiere Archinti — giornate e spese

Web app per gestire la ristrutturazione della casa di **via Archinti 36, Lodi**:
legge i file mensili dei conteggi (`Conteggi_<Mese>_<Anno>.docx`) con le giornate
passate in cantiere e le spese, li salva in un database online (Supabase) e
calcola i riepiloghi per mese, per persona e per categoria di spesa.

## Cosa fa

| Sezione | Funzione |
|---|---|
| **Riepilogo** | Totale cantiere, manodopera, spese; grafico per mese; giornate per persona; spese per categoria; esportazione CSV e **"Esporta tutto in Excel"**: un unico .xlsx con riepilogo, giornate per persona, dettaglio giornate, spese, spese per categoria, soci e pagamenti tra soci |
| **Importa** | Trascini uno o più `.docx`: l'app li legge e mostra un'**anteprima** (giornate, spese, totali calcolati vs. totale scritto, segnalazioni). Nulla viene salvato finché non premi "Salva nel database". Reimportare un mese lo sostituisce (con conferma). Il file originale viene archiviato. |
| **Mesi** | Dettaglio di ogni mese; aggiunta / modifica / eliminazione manuale di giornate e spese; download del file originale |
| **Segnalazioni** | Possibili errori trovati nei file, con la correzione proposta. **I dati restano come scritti finché un amministratore non approva.** |
| **Soci** | **Dare e avere** tra soci: ogni giornata vale V € (es. 150 = 3 quote da 50), chi lavora riceve la quota da ciascuno degli altri; dettaglio coppia per coppia e "per chiudere i conti" compensato. **Registro dei pagamenti in euro** (chi, a chi, quanto, data, nota) scalati dal dare e avere. Il valore della giornata si imposta qui (solo admin) |
| **Persone** | Anagrafica, **tariffa giornaliera** (mezza giornata = metà), nomi alternativi usati nei file |
| **Membri** | (solo admin) chi può accedere e con quale ruolo |

### Come vengono letti i file

```
DESCRIZIONE:
15/07/2026   Manodopera Ale/mamma/papa/fra     1g     ← tutti 1 giornata
29/09/2026   Ale   Francy 1/2g                 1g     ← Ale 1g, Francy ½g
TOTALE  Ale 10g  mamma 1 ½ g ...                      ← confrontato con la somma delle righe
SPESE MATERIALE
Camion macerie        450,00€                         ← categoria assegnata in automatico
```

- Quantità accettate: `1g`, `1/2g`, `½g`, `1 ½ g`, `10 1/2g`.
- Nomi separati da `/`, spazi o virgole; `2Ragazzi` = gruppo "Ragazzi" (nota "2 persone").
- Nei file **mamma / papà** indicano **Oliviero**: una sola giornata anche se compaiono entrambi. **Fra / Franci / Francy** sono la stessa persona.
- **Franci** e **Ragazzi** sono disattivati in *Persone*: le loro giornate nei file non vengono conteggiate (l'importazione lo segnala come "Persona esclusa"). Riattivandoli, i file importati da quel momento le conteggiano di nuovo. I nomi alternativi si modificano in *Persone*; quando compare un nome nuovo l'app chiede a chi associarlo e se lo ricorda.
- Il mese del conteggio si ricava dal nome del file (modificabile nell'anteprima).

### Segnalazioni rilevate

| Tipo | Esempio nei file attuali | Correzione proposta |
|---|---|---|
| Data fuori mese | Agosto: righe `17/07 … 21/07` | → `17/08 … 21/08` (se coerente con la sequenza delle righe) |
| Anno errato | Settembre `02/09/2016`, Ottobre `13/10/2016` | → 2026 |
| Totale diverso | Ottobre: Davide scritto 1½g, righe 2½g; Mamma e Papà scritto 3g, righe 4g | presa visione (vale la somma delle righe) |
| Giorno a cavallo | Settembre: `31/08` | solo verifica |
| Doppione | stessa persona, stesso giorno in due mesi | eliminazione della riga |
| Nome sconosciuto | un nome mai visto | associazione a persona esistente o nuova |

Approvare una correzione sulla data risolve in automatico eventuali "doppioni"
collegati.

## Ruoli e sicurezza

L'accesso è con email e password (Supabase Auth). Possono vedere i dati **solo le
email presenti nella tabella `cantiere_membri`**:

- `admin`: tutto, comprese approvazione correzioni, tariffe e membri;
- `editor`: importa file e modifica giornate/spese;
- `lettore`: sola consultazione.

Le regole sono applicate dal database (Row Level Security), non solo
dall'interfaccia. Gli utenti anonimi sono esclusi.

### Primo accesso (da fare una volta)

1. Aggiungi la tua email come amministratore, dall'editor SQL di Supabase:
   ```sql
   insert into public.cantiere_membri (email, ruolo, nome)
   values ('la-tua-email@esempio.it', 'admin', 'Il tuo nome');
   ```
2. Apri l'app, premi **Registrati** con la stessa email e conferma dal link ricevuto.
3. Dalla sezione **Membri** potrai poi aggiungere gli altri (es. Ale come `editor`).

> In Supabase → *Authentication → URL Configuration* imposta come *Site URL*
> (e tra i *Redirect URLs*) l'indirizzo dove pubblichi l'app, altrimenti i link
> di conferma e di recupero password puntano a `localhost`.

## Modalità demo

Dalla schermata di accesso, **"Prova la demo senza account"** (oppure `?demo=1`
nell'indirizzo): stessa app, ma i dati restano nel browser. Utile per provare
l'importazione senza toccare il database.

## Sviluppo

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # test del parser e del flusso completo sui 4 file reali
npm run build    # crea la cartella dist/ da pubblicare
```

Struttura:

```
src/lib/docx.js          estrazione del testo dai .docx
src/lib/parser.js        lettura giornate/spese/totali e segnalazioni
src/lib/calcoli.js       riepiloghi e costi
src/data/supabaseStore.js  accesso al database online
src/data/demoStore.js      stessa interfaccia, dati nel browser
src/ui/*.js              pagine
supabase/migrations/     schema del database (tabelle cantiere_*)
test/                    test automatici + file di esempio
```

### Database

Progetto Supabase **"Archinti Gestione Spese"**. Le tabelle dell'app hanno il
prefisso `cantiere_` (persone, importazioni, giornate, spese, anomalie, membri);
le tabelle preesistenti del progetto non sono usate né modificate. Le funzioni
`cantiere_importa` (importazione atomica di un mese) e
`cantiere_approva_anomalia` (applica una correzione approvata) sono in
`supabase/migrations/`. I file originali vanno nel bucket privato
`cantiere-conteggi`.

URL e chiave pubblica sono in `src/config.js` (sovrascrivibili con
`VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY`): la chiave "publishable" è fatta per
stare nel browser, la protezione dei dati è data dalle regole del database.

### Pubblicazione

`npm run build` produce `dist/`, una cartella statica pubblicabile ovunque
(Netlify, Vercel, Cloudflare Pages, GitHub Pages). Per Netlify le impostazioni di
build sono già in `netlify.toml`: basta collegare il sito a questo repository. È incluso un workflow
GitHub Actions (`.github/workflows/pages.yml`) che si avvia a mano o ad ogni push
su `main`; GitHub Pages va prima attivato nelle impostazioni del repository
(*Settings → Pages → Source: GitHub Actions*). Per i repository privati Pages
richiede un piano GitHub a pagamento.
