// Modalità demo: stessi comandi del database online, ma i dati restano solo
// in questo browser. Riproduce la logica delle funzioni SQL
// cantiere_importa / cantiere_approva_anomalia.
import { PERSONE_PREDEFINITE } from '../lib/parser.js';

const CHIAVE = 'cantiere-archinti-demo-v1';
const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `id-${Math.random().toString(36).slice(2)}-${Date.now()}`);
const adesso = () => new Date().toISOString();
const EMAIL_DEMO = 'demo@esempio.it';

function statoIniziale() {
  return {
    persone: PERSONE_PREDEFINITE.map((p) => ({ id: uuid(), nome: p.nome, alias: [...p.alias], gruppo: p.gruppo, socio: !!p.socio, tariffa_giornaliera: 0, attiva: p.attiva !== false, note: null })),
    importazioni: [], giornate: [], spese: [], anomalie: [], file: {},
    pagamenti: [], impostazioni: { valore_giornata_soci: 0 },
    membri: [{ email: EMAIL_DEMO, ruolo: 'admin', nome: 'Utente demo' }],
  };
}

export function creaDemoStore({ persistente = true } = {}) {
  let db = null;
  try {
    if (persistente) db = JSON.parse(localStorage.getItem(CHIAVE) || 'null');
  } catch { db = null; }
  db ||= statoIniziale();
  const salva = () => {
    if (!persistente) return;
    try { localStorage.setItem(CHIAVE, JSON.stringify({ ...db, file: {} })); } catch { /* spazio esaurito o storage bloccato */ }
  };
  const copia = (x) => JSON.parse(JSON.stringify(x));

  const store = {
    demo: true,
    async sessione() { return { email: EMAIL_DEMO }; },
    suCambioAuth() {},
    async accedi() {}, async registrati() { return { daConfermare: false }; },
    async recuperaPassword() {}, async nuovaPassword() {},
    async esci() {},
    async ruolo() { return 'admin'; },
    azzera() { db = statoIniziale(); salva(); },

    async caricaTutto() {
      db.pagamenti ||= [];
      db.impostazioni ||= { valore_giornata_soci: 0 };
      const { persone, importazioni, giornate, spese, anomalie, pagamenti, impostazioni } = copia(db);
      return { persone, importazioni, giornate, spese, anomalie, pagamenti, impostazioni };
    },

    async caricaFile(mese, file) {
      const path = `${mese.slice(0, 7)}/${Date.now()}_${file.name}`;
      db.file[path] = file;
      return path;
    },
    async urlFile(path) {
      const f = db.file[path];
      if (!f) throw new Error('In modalità demo il file originale è disponibile solo nella sessione in cui è stato caricato.');
      return URL.createObjectURL(f);
    },

    async importa(p, sostituisci) {
      const esistente = db.importazioni.find((i) => i.mese === p.mese);
      if (esistente) {
        if (!sostituisci) throw Object.assign(new Error('Il conteggio di questo mese è già stato importato.'), { codice: 'ESISTE_GIA' });
        await store.eliminaImportazione(esistente.id);
      }
      const imp = { id: uuid(), mese: p.mese, nome_file: p.nome_file, file_path: p.file_path || null, testo_originale: p.testo_originale, totali_scritti: p.totali_scritti, caricato_da: EMAIL_DEMO, created_at: adesso() };
      db.importazioni.push(imp);
      const mappa = {};
      for (const g of p.giornate || []) {
        const id = uuid();
        mappa[g.key] = id;
        db.giornate.push({ id, importazione_id: imp.id, mese: p.mese, data: g.data, persona_id: g.persona_id || null, nome_originale: g.nome_originale, quantita: Number(g.quantita), riga_originale: g.riga_originale, note: g.note || null, created_at: adesso(), updated_at: adesso() });
      }
      for (const s of p.spese || []) {
        db.spese.push({ id: uuid(), importazione_id: imp.id, mese: p.mese, data: s.data || null, descrizione: s.descrizione, importo: Number(s.importo), categoria: s.categoria, riga_originale: s.riga_originale, note: null, created_at: adesso() });
      }
      const anom = {};
      for (const a of p.anomalie || []) {
        let pr = { ...(a.proposta || { azione: 'nessuna' }) };
        if (pr.giornate) {
          pr.giornata_ids = pr.giornate.map((k) => mappa[k]).filter(Boolean);
          delete pr.giornate;
        }
        const id = uuid();
        if (a.key) anom[a.key] = id;
        db.anomalie.push({ id, importazione_id: imp.id, tipo: a.tipo, gravita: a.gravita || 'avviso', messaggio: a.messaggio, riga_originale: a.riga_originale, proposta: pr, stato: 'aperta', risolta_da: null, risolta_il: null, created_at: adesso() });
      }
      salva();
      return { importazione_id: imp.id, giornate: mappa, anomalie: anom };
    },

    async eliminaImportazione(id) {
      db.importazioni = db.importazioni.filter((i) => i.id !== id);
      db.giornate = db.giornate.filter((g) => g.importazione_id !== id);
      db.spese = db.spese.filter((s) => s.importazione_id !== id);
      db.anomalie = db.anomalie.filter((a) => a.importazione_id !== id);
      salva();
    },

    async approva(id, proposta = null) {
      const a = db.anomalie.find((x) => x.id === id);
      if (!a) throw new Error('Segnalazione non trovata');
      if (a.stato !== 'aperta') throw new Error('Segnalazione già gestita');
      let pr = proposta ? { giornata_ids: a.proposta?.giornata_ids || [], ...proposta } : { ...(a.proposta || { azione: 'nessuna' }) };
      const ids = new Set(pr.giornata_ids || []);
      const chiudi = (x, stato) => Object.assign(x, { stato, risolta_da: EMAIL_DEMO, risolta_il: adesso() });
      switch (pr.azione || 'nessuna') {
        case 'cambia_data':
          db.giornate.filter((g) => ids.has(g.id)).forEach((g) => { g.data = pr.nuova_data; g.updated_at = adesso(); });
          db.anomalie
            .filter((o) => o.stato === 'aperta' && o.tipo === 'duplicato' && o.id !== id && (o.proposta?.giornata_ids || []).some((x) => ids.has(x)))
            .forEach((o) => chiudi(o, 'superata'));
          break;
        case 'rimuovi_giornate':
          db.giornate = db.giornate.filter((g) => !ids.has(g.id));
          break;
        case 'associa_persona': {
          let persona = db.persone.find((p) => p.id === pr.persona_id);
          const norm = (pr.nome_norm || '').trim().toLowerCase();
          if (!persona) {
            const nome = (pr.nuova_persona || '').trim();
            if (!nome) throw new Error('Indica a quale persona associare il nome');
            persona = db.persone.find((p) => p.nome === nome);
            if (!persona) {
              persona = { id: uuid(), nome, alias: norm ? [norm] : [], gruppo: false, tariffa_giornaliera: 0, attiva: true, note: null };
              db.persone.push(persona);
            }
          }
          if (norm) {
            if (!persona.alias.includes(norm)) persona.alias.push(norm);
            for (const o of db.anomalie) {
              if (o.stato === 'aperta' && o.tipo === 'persona_sconosciuta' && o.id !== id && (o.proposta?.nome_norm || '').toLowerCase() === norm) {
                (o.proposta.giornata_ids || []).forEach((x) => ids.add(x));
                chiudi(o, 'superata');
              }
            }
          }
          db.giornate.filter((g) => ids.has(g.id)).forEach((g) => { g.persona_id = persona.id; g.updated_at = adesso(); });
          pr = { ...pr, persona_id: persona.id };
          break;
        }
        case 'nessuna': break;
        default: throw new Error(`Azione sconosciuta: ${pr.azione}`);
      }
      chiudi(a, 'approvata');
      a.proposta = pr;
      salva();
    },
    async ignora(id) {
      const a = db.anomalie.find((x) => x.id === id);
      if (a) Object.assign(a, { stato: 'ignorata', risolta_da: EMAIL_DEMO, risolta_il: adesso() });
      salva();
    },
    async riapri(id) {
      const a = db.anomalie.find((x) => x.id === id);
      if (a && a.stato === 'ignorata') Object.assign(a, { stato: 'aperta', risolta_da: null, risolta_il: null });
      salva();
    },

    async salvaGiornata(g) {
      if (g.id) Object.assign(db.giornate.find((x) => x.id === g.id), g, { updated_at: adesso() });
      else db.giornate.push({ importazione_id: null, riga_originale: null, note: null, ...g, id: uuid(), created_at: adesso(), updated_at: adesso() });
      salva();
    },
    async eliminaGiornata(id) { db.giornate = db.giornate.filter((g) => g.id !== id); salva(); },
    async salvaSpesa(s) {
      if (s.id) Object.assign(db.spese.find((x) => x.id === s.id), s);
      else db.spese.push({ importazione_id: null, riga_originale: null, note: null, data: null, ...s, id: uuid(), created_at: adesso() });
      salva();
    },
    async eliminaSpesa(id) { db.spese = db.spese.filter((s) => s.id !== id); salva(); },

    async salvaPersona(p) {
      if (p.id) Object.assign(db.persone.find((x) => x.id === p.id), p);
      else {
        if (db.persone.some((x) => x.nome === p.nome)) throw new Error('Esiste già una persona con questo nome');
        db.persone.push({ alias: [], gruppo: false, socio: false, tariffa_giornaliera: 0, attiva: true, note: null, ...p, id: uuid() });
      }
      salva();
    },
    async eliminaPersona(id) {
      db.persone = db.persone.filter((p) => p.id !== id);
      db.giornate.forEach((g) => { if (g.persona_id === id) g.persona_id = null; });
      salva();
    },

    async salvaPagamento(pg) {
      if (pg.da_persona_id === pg.a_persona_id) throw new Error('Chi paga e chi riceve devono essere persone diverse');
      db.pagamenti ||= [];
      if (pg.id) Object.assign(db.pagamenti.find((x) => x.id === pg.id), pg);
      else db.pagamenti.push({ note: null, ...pg, id: uuid(), creato_da: EMAIL_DEMO, created_at: adesso() });
      salva();
    },
    async eliminaPagamento(id) { db.pagamenti = (db.pagamenti || []).filter((p) => p.id !== id); salva(); },
    async salvaImpostazione(chiave, valore) { db.impostazioni = { ...(db.impostazioni || {}), [chiave]: valore }; salva(); },

    async membri() { return copia(db.membri); },
    async salvaMembro(m) {
      const email = m.email.trim().toLowerCase();
      const e = db.membri.find((x) => x.email === email);
      if (e) Object.assign(e, m, { email }); else db.membri.push({ ...m, email });
      salva();
    },
    async eliminaMembro(email) { db.membri = db.membri.filter((m) => m.email !== email); salva(); },
  };
  return store;
}
