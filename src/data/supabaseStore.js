// Accesso ai dati su Supabase (database online).
import { createClient } from '@supabase/supabase-js';

const BUCKET = 'cantiere-conteggi';

function errore(e) {
  if (!e) return null;
  const msg = e.message || String(e);
  if (/ESISTE_GIA/.test(msg)) return Object.assign(new Error('Il conteggio di questo mese è già stato importato.'), { codice: 'ESISTE_GIA' });
  if (/permission|permessi|42501|row-level security/i.test(msg)) return new Error(`Permessi insufficienti: ${msg}`);
  return new Error(msg);
}
const ok = ({ data, error }) => {
  if (error) throw errore(error);
  return data;
};

export function creaSupabaseStore({ url, chiave }) {
  const sb = createClient(url, chiave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

  async function tutte(tabella, ordine) {
    const pagina = 1000;
    let da = 0;
    const out = [];
    for (;;) {
      const righe = ok(await sb.from(tabella).select('*').order(ordine, { ascending: true }).order('id').range(da, da + pagina - 1));
      out.push(...righe);
      if (righe.length < pagina) return out;
      da += pagina;
    }
  }

  return {
    demo: false,

    // --- autenticazione ---------------------------------------------------
    async sessione() {
      const { data } = await sb.auth.getSession();
      return data.session ? { email: data.session.user.email } : null;
    },
    suCambioAuth(cb) {
      sb.auth.onAuthStateChange((evento, session) => cb(evento, session ? { email: session.user.email } : null));
    },
    async accedi(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
    async registrati(email, password) {
      const data = ok(await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split('#')[0] } }));
      return { daConfermare: !data.session };
    },
    async recuperaPassword(email) {
      ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] }));
    },
    async nuovaPassword(password) { ok(await sb.auth.updateUser({ password })); },
    async esci() { await sb.auth.signOut(); },
    async ruolo() { return ok(await sb.rpc('cantiere_ruolo')); },

    // --- lettura ------------------------------------------------------------
    async caricaTutto() {
      const [persone, importazioni, giornate, spese, anomalie, pagamenti, righeImpostazioni] = await Promise.all([
        tutte('cantiere_persone', 'nome'),
        tutte('cantiere_importazioni', 'mese'),
        tutte('cantiere_giornate', 'data'),
        tutte('cantiere_spese', 'mese'),
        tutte('cantiere_anomalie', 'created_at'),
        tutte('cantiere_pagamenti_soci', 'data'),
        ok(await sb.from('cantiere_impostazioni').select('*')),
      ]);
      const impostazioni = Object.fromEntries(righeImpostazioni.map((r) => [r.chiave, r.valore]));
      return { persone, importazioni, giornate, spese, anomalie, pagamenti, impostazioni };
    },

    // --- importazione ---------------------------------------------------------
    async caricaFile(mese, file) {
      const nome = file.name.normalize('NFD').replace(/[^\w.\-]+/g, '_');
      const path = `${mese.slice(0, 7)}/${Date.now()}_${nome}`;
      ok(await sb.storage.from(BUCKET).upload(path, file, { upsert: false, contentType: file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
      return path;
    },
    async urlFile(path) {
      const data = ok(await sb.storage.from(BUCKET).createSignedUrl(path, 120));
      return data.signedUrl;
    },
    async importa(payload, sostituisci) {
      return ok(await sb.rpc('cantiere_importa', { p: payload, p_sostituisci: !!sostituisci }));
    },
    async eliminaImportazione(id) { ok(await sb.from('cantiere_importazioni').delete().eq('id', id)); },

    // --- anomalie -------------------------------------------------------------
    async approva(id, proposta = null) { ok(await sb.rpc('cantiere_approva_anomalia', { p_id: id, p_proposta: proposta })); },
    async ignora(id, email) {
      ok(await sb.from('cantiere_anomalie').update({ stato: 'ignorata', risolta_da: email, risolta_il: new Date().toISOString() }).eq('id', id));
    },
    async riapri(id) {
      ok(await sb.from('cantiere_anomalie').update({ stato: 'aperta', risolta_da: null, risolta_il: null }).eq('id', id).eq('stato', 'ignorata'));
    },

    // --- giornate e spese -------------------------------------------------
    async salvaGiornata(g) {
      const { id, ...campi } = g;
      if (id) ok(await sb.from('cantiere_giornate').update({ ...campi, updated_at: new Date().toISOString() }).eq('id', id));
      else ok(await sb.from('cantiere_giornate').insert(campi));
    },
    async eliminaGiornata(id) { ok(await sb.from('cantiere_giornate').delete().eq('id', id)); },
    async salvaSpesa(s) {
      const { id, ...campi } = s;
      if (id) ok(await sb.from('cantiere_spese').update(campi).eq('id', id));
      else ok(await sb.from('cantiere_spese').insert(campi));
    },
    async eliminaSpesa(id) { ok(await sb.from('cantiere_spese').delete().eq('id', id)); },

    // --- persone ------------------------------------------------------------
    async salvaPersona(p) {
      const { id, ...campi } = p;
      if (id) ok(await sb.from('cantiere_persone').update(campi).eq('id', id));
      else ok(await sb.from('cantiere_persone').insert(campi));
    },
    async eliminaPersona(id) { ok(await sb.from('cantiere_persone').delete().eq('id', id)); },

    // --- pagamenti tra soci e impostazioni ------------------------------------
    async salvaPagamento(pg) {
      const { id, ...campi } = pg;
      if (id) ok(await sb.from('cantiere_pagamenti_soci').update(campi).eq('id', id));
      else ok(await sb.from('cantiere_pagamenti_soci').insert(campi));
    },
    async eliminaPagamento(id) { ok(await sb.from('cantiere_pagamenti_soci').delete().eq('id', id)); },
    async salvaImpostazione(chiave, valore) {
      ok(await sb.from('cantiere_impostazioni').upsert({ chiave, valore, updated_at: new Date().toISOString() }));
    },

    // --- membri -------------------------------------------------------------
    async membri() { return ok(await sb.from('cantiere_membri').select('*').order('email')); },
    async salvaMembro(m) { ok(await sb.from('cantiere_membri').upsert({ ...m, email: m.email.trim().toLowerCase() })); },
    async eliminaMembro(email) { ok(await sb.from('cantiere_membri').delete().eq('email', email)); },
  };
}
