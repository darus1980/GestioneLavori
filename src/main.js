import './styles.css';
import { h, svuota, toast, conAttesa, campo } from './ui/dom.js';
import { SUPABASE_URL, SUPABASE_KEY, NOME_CANTIERE } from './config.js';
import { calcolaRiepilogo } from './lib/calcoli.js';
import { vistaRiepilogo } from './ui/riepilogo.js';
import { vistaImporta } from './ui/importa.js';
import { vistaElencoMesi, vistaMese } from './ui/mesi.js';
import { vistaPersone } from './ui/persone.js';
import { vistaAnomalie } from './ui/anomalie.js';
import { vistaMembri } from './ui/membri.js';
import { vistaSoci } from './ui/soci.js';

const radice = document.getElementById('app');
const modoDemo = new URLSearchParams(location.search).has('demo');

const app = {
  store: null,
  sessione: null,
  ruolo: null,
  dati: { persone: [], importazioni: [], giornate: [], spese: [], anomalie: [], pagamenti: [], impostazioni: {} },
  riepilogo: null,
  get puoScrivere() { return this.ruolo === 'admin' || this.ruolo === 'editor'; },
  get isAdmin() { return this.ruolo === 'admin'; },

  async ricarica() {
    this.dati = await this.store.caricaTutto();
    this.riepilogo = calcolaRiepilogo(this.dati);
    this.ridisegna();
  },
  naviga(vista, param) {
    const nuovo = `#/${vista}${param ? `/${param}` : ''}`;
    if (location.hash === nuovo) this.ridisegna();
    else location.hash = nuovo;
  },
  ridisegna() { disegnaApp(); },

  /** Gestori comuni per approvare / ignorare / riaprire una segnalazione. */
  azioniAnomalia(a) {
    return {
      onApprova: (bottone, proposta) => conAttesa(bottone, async () => {
        if (proposta?.azione === 'associa_persona' && !proposta.persona_id && !proposta.nuova_persona) throw new Error('Scegli una persona o scrivi il nome della nuova persona');
        await app.store.approva(a.id, proposta);
        await app.ricarica();
        toast('Correzione approvata');
      }),
      onIgnora: (bottone) => conAttesa(bottone, async () => { await app.store.ignora(a.id, app.sessione?.email); await app.ricarica(); }),
      onRiapri: (bottone) => conAttesa(bottone, async () => { await app.store.riapri(a.id); await app.ricarica(); }),
    };
  },
};

// --- Navigazione --------------------------------------------------------------

const VOCI = [
  { id: 'riepilogo', testo: 'Riepilogo', icona: '📊' },
  { id: 'importa', testo: 'Importa', icona: '⬆', serve: 'scrivere' },
  { id: 'mesi', testo: 'Mesi', icona: '📅' },
  { id: 'anomalie', testo: 'Segnalazioni', icona: '⚠' },
  { id: 'soci', testo: 'Soci', icona: '🤝' },
  { id: 'persone', testo: 'Persone', icona: '👷' },
  { id: 'membri', testo: 'Membri', icona: '🔑', serve: 'admin' },
];

function rottaCorrente() {
  const [vista = 'riepilogo', param] = location.hash.replace(/^#\/?/, '').split('/');
  return { vista: VOCI.some((v) => v.id === vista) ? vista : 'riepilogo', param };
}

function disegnaApp() {
  if (!app.riepilogo) return;
  const { vista, param } = rottaCorrente();
  const voci = VOCI.filter((v) => !v.serve || (v.serve === 'admin' ? app.isAdmin : app.puoScrivere));
  const aperte = app.riepilogo.anomalieAperte;

  let contenuto;
  switch (vista) {
    case 'importa': contenuto = vistaImporta(app); break;
    case 'mesi': contenuto = param ? vistaMese(app, param) : vistaElencoMesi(app); break;
    case 'anomalie': contenuto = vistaAnomalie(app); break;
    case 'soci': contenuto = vistaSoci(app); break;
    case 'persone': contenuto = vistaPersone(app); break;
    case 'membri': contenuto = app.isAdmin ? vistaMembri(app) : vistaRiepilogo(app); break;
    default: contenuto = vistaRiepilogo(app);
  }

  const scroll = window.scrollY;
  const stessaVista = radice.dataset.vista === `${vista}/${param || ''}`;
  radice.dataset.vista = `${vista}/${param || ''}`;
  svuota(radice,
    app.store.demo && h('div', { class: 'banner-demo' },
      h('span', h('strong', 'Modalità demo'), ' — i dati restano solo in questo browser, non nel database online.'),
      h('span', { class: 'azioni' },
        h('button', { class: 'btn btn-piccolo', onclick: () => { if (confirm('Cancellare tutti i dati della demo?')) { app.store.azzera(); app.ricarica(); } } }, 'Azzera demo'),
        h('a', { class: 'btn btn-piccolo', href: location.pathname }, 'Esci dalla demo'))),
    h('header', { class: 'testata' },
      h('div', { class: 'marchio' },
        h('div', { class: 'logo', 'aria-hidden': 'true' }, '🏠'),
        h('div', h('div', { class: 'titolo-app' }, 'Cantiere Archinti'), h('div', { class: 'sottotitolo' }, `Ristrutturazione · ${NOME_CANTIERE}`))),
      h('div', { class: 'utente' },
        h('span', { class: 'muto' }, `${app.sessione?.email || ''} · ${app.ruolo}`),
        !app.store.demo && h('button', { class: 'btn btn-piccolo', onclick: async () => { await app.store.esci(); location.reload(); } }, 'Esci'))),
    h('nav', { class: 'menu', 'aria-label': 'Sezioni' }, voci.map((v) => h('a', {
      href: `#/${v.id}`, class: vista === v.id ? 'attivo' : '', 'aria-current': vista === v.id ? 'page' : null,
    }, h('span', { class: 'menu-icona', 'aria-hidden': 'true' }, v.icona), h('span', v.testo),
    v.id === 'anomalie' && aperte > 0 && h('span', { class: 'contatore' }, String(aperte))))),
    h('main', { class: 'contenuto' }, contenuto),
    h('footer', { class: 'piede muto' }, 'Giornate e spese della ristrutturazione · i costi della manodopera usano le tariffe impostate in "Persone"'),
  );
  if (stessaVista) window.scrollTo(0, scroll);
  else window.scrollTo(0, 0);
}

window.addEventListener('hashchange', () => disegnaApp());

// --- Schermate di accesso -------------------------------------------------------

function schermataAccesso(messaggio) {
  const email = h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true });
  const password = h('input', { type: 'password', name: 'password', autocomplete: 'current-password', required: true, minlength: '6' });
  const esito = h('p', { class: 'esito', role: 'status' }, messaggio || '');
  const form = h('form', {
    class: 'pila-piccola',
    onsubmit: async (e) => {
      e.preventDefault();
      await conAttesa(e.submitter, async () => {
        await app.store.accedi(email.value.trim(), password.value);
        await avvia();
      });
    },
  },
  campo('Email', email),
  campo('Password', password),
  h('button', { class: 'btn btn-primario', type: 'submit' }, 'Accedi'),
  h('div', { class: 'riga-controlli centrato' },
    h('button', {
      class: 'btn btn-link', type: 'button',
      onclick: async (e) => {
        if (!form.reportValidity()) return;
        await conAttesa(e.currentTarget, async () => {
          const r = await app.store.registrati(email.value.trim(), password.value);
          if (r.daConfermare) esito.textContent = 'Registrazione fatta: controlla la posta e clicca il link di conferma, poi accedi.';
          else await avvia();
        });
      },
    }, 'Registrati'),
    h('button', {
      class: 'btn btn-link', type: 'button',
      onclick: async (e) => {
        if (!email.reportValidity()) return;
        await conAttesa(e.currentTarget, async () => {
          await app.store.recuperaPassword(email.value.trim());
          esito.textContent = 'Ti abbiamo inviato un\'email per impostare una nuova password.';
        });
      },
    }, 'Password dimenticata?')),
  esito);

  svuota(radice, h('div', { class: 'accesso' },
    h('div', { class: 'scheda accesso-box' },
      h('div', { class: 'logo grande', 'aria-hidden': 'true' }, '🏠'),
      h('h1', 'Cantiere Archinti'),
      h('p', { class: 'muto' }, `Giornate in cantiere e spese · ${NOME_CANTIERE}`),
      form,
      h('hr'),
      h('a', { class: 'btn btn-secondario', href: '?demo=1#/riepilogo' }, 'Prova la demo senza account'),
      h('small', { class: 'muto' }, 'Nella demo i dati restano solo nel tuo browser.'))));
}

function schermataNuovaPassword() {
  const pw = h('input', { type: 'password', required: true, minlength: '6', autocomplete: 'new-password' });
  svuota(radice, h('div', { class: 'accesso' }, h('form', {
    class: 'scheda accesso-box pila-piccola',
    onsubmit: async (e) => {
      e.preventDefault();
      await conAttesa(e.submitter, async () => { await app.store.nuovaPassword(pw.value); toast('Password aggiornata'); history.replaceState(null, '', location.pathname); await avvia(); });
    },
  }, h('h2', 'Imposta la nuova password'), campo('Nuova password', pw), h('button', { class: 'btn btn-primario', type: 'submit' }, 'Salva'))));
}

function schermataNonAutorizzato() {
  svuota(radice, h('div', { class: 'accesso' }, h('div', { class: 'scheda accesso-box pila-piccola' },
    h('h2', 'Accesso non ancora abilitato'),
    h('p', `Sei entrato come ${app.sessione.email}, ma questa email non è tra i membri del cantiere.`),
    h('p', { class: 'muto' }, 'Chiedi a un amministratore di aggiungerla nella sezione "Membri", poi ricarica la pagina.'),
    h('div', { class: 'riga-controlli' },
      h('button', { class: 'btn btn-primario', onclick: () => location.reload() }, 'Ricarica'),
      h('button', { class: 'btn', onclick: async () => { await app.store.esci(); location.reload(); } }, 'Esci')))));
}

// --- Avvio -------------------------------------------------------------------------

async function avvia() {
  app.sessione = await app.store.sessione();
  if (!app.sessione) return schermataAccesso();
  try {
    app.ruolo = await app.store.ruolo();
  } catch (e) {
    return schermataAccesso(`Errore di collegamento al database: ${e.message}`);
  }
  if (!app.ruolo) return schermataNonAutorizzato();
  svuota(radice, h('div', { class: 'caricamento' }, 'Caricamento dati…'));
  try {
    await app.ricarica();
  } catch (e) {
    svuota(radice, h('div', { class: 'accesso' }, h('div', { class: 'scheda accesso-box' }, h('h2', 'Errore'), h('p', e.message), h('button', { class: 'btn', onclick: () => location.reload() }, 'Riprova'))));
  }
}

async function inizializza() {
  if (modoDemo) {
    const { creaDemoStore } = await import('./data/demoStore.js');
    app.store = creaDemoStore();
  } else {
    const { creaSupabaseStore } = await import('./data/supabaseStore.js');
    app.store = creaSupabaseStore({ url: SUPABASE_URL, chiave: SUPABASE_KEY });
    // link "password dimenticata" ricevuto via email
    app.store.suCambioAuth((evento) => { if (evento === 'PASSWORD_RECOVERY') schermataNuovaPassword(); });
    if (/type=recovery/.test(location.hash)) return schermataNuovaPassword();
  }
  await avvia();
}

inizializza();
