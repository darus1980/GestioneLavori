// Calcoli di riepilogo: giornate, costi manodopera e spese per mese / persona / categoria.
import { normalizzaNome, CATEGORIA_ALTRO } from './parser.js';

export const chiaveGiornata = (g) => (g.persona_id ? g.persona_id : `nome:${normalizzaNome(g.nome_originale)}`);

export function nomePersona(g, personeById) {
  return personeById.get(g.persona_id)?.nome || `${g.nome_originale || '?'} (non associato)`;
}

export function costoGiornata(g, personeById) {
  const p = personeById.get(g.persona_id);
  return (Number(g.quantita) || 0) * (Number(p?.tariffa_giornaliera) || 0);
}

const arrotonda = (n) => Math.round(n * 100) / 100;

/**
 * @param {{persone, giornate, spese, anomalie, importazioni}} dati
 */
export function calcolaRiepilogo(dati) {
  const personeById = new Map((dati.persone || []).map((p) => [p.id, p]));
  const mesi = new Map();
  const persone = new Map();
  const categorie = new Map();
  const mese = (m) => {
    if (!mesi.has(m)) {
      mesi.set(m, { mese: m, giornate: 0, manodopera: 0, spese: 0, perPersona: new Map(), perCategoria: new Map(), anomalieAperte: 0, importato: false });
    }
    return mesi.get(m);
  };

  for (const i of dati.importazioni || []) mese(i.mese).importato = true;

  for (const g of dati.giornate || []) {
    const q = Number(g.quantita) || 0;
    const costo = costoGiornata(g, personeById);
    const m = mese(g.mese);
    m.giornate += q;
    m.manodopera += costo;
    const k = chiaveGiornata(g);
    const pm = m.perPersona.get(k) || { giornate: 0, costo: 0 };
    pm.giornate += q;
    pm.costo += costo;
    m.perPersona.set(k, pm);

    if (!persone.has(k)) {
      const p = personeById.get(g.persona_id);
      persone.set(k, {
        chiave: k, id: p?.id || null, nome: nomePersona(g, personeById),
        tariffa: Number(p?.tariffa_giornaliera) || 0, giornate: 0, costo: 0, perMese: new Map(), associata: !!p,
      });
    }
    const pp = persone.get(k);
    pp.giornate += q;
    pp.costo += costo;
    pp.perMese.set(g.mese, (pp.perMese.get(g.mese) || 0) + q);
  }

  for (const s of dati.spese || []) {
    const imp = Number(s.importo) || 0;
    const cat = s.categoria || CATEGORIA_ALTRO;
    const m = mese(s.mese);
    m.spese += imp;
    m.perCategoria.set(cat, (m.perCategoria.get(cat) || 0) + imp);
    const c = categorie.get(cat) || { categoria: cat, totale: 0, voci: 0, perMese: new Map() };
    c.totale += imp;
    c.voci += 1;
    c.perMese.set(s.mese, (c.perMese.get(s.mese) || 0) + imp);
    categorie.set(cat, c);
  }

  const impMese = new Map((dati.importazioni || []).map((i) => [i.id, i.mese]));
  let anomalieAperte = 0;
  for (const a of dati.anomalie || []) {
    if (a.stato !== 'aperta') continue;
    anomalieAperte++;
    const m = impMese.get(a.importazione_id);
    if (m) mese(m).anomalieAperte++;
  }

  const elencoMesi = [...mesi.values()]
    .map((m) => ({ ...m, manodopera: arrotonda(m.manodopera), spese: arrotonda(m.spese), totale: arrotonda(m.manodopera + m.spese) }))
    .sort((a, b) => a.mese.localeCompare(b.mese));
  const totali = elencoMesi.reduce(
    (t, m) => ({ giornate: t.giornate + m.giornate, manodopera: t.manodopera + m.manodopera, spese: t.spese + m.spese, totale: t.totale + m.totale }),
    { giornate: 0, manodopera: 0, spese: 0, totale: 0 },
  );
  for (const k of Object.keys(totali)) totali[k] = arrotonda(totali[k]);

  return {
    mesi: elencoMesi,
    persone: [...persone.values()].sort((a, b) => b.giornate - a.giornate || a.nome.localeCompare(b.nome)),
    categorie: [...categorie.values()].sort((a, b) => b.totale - a.totale),
    totali,
    anomalieAperte,
    tariffeMancanti: [...persone.values()].filter((p) => p.associata && !p.tariffa).map((p) => p.nome),
  };
}

export const euro = (n) => `${(Number(n) || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`;

/** Passo "tondo" per gli assi dei grafici (1, 2, 2,5, 5 × 10^n). */
export function passoTondo(valore) {
  if (!(valore > 0)) return 1;
  const e = 10 ** Math.floor(Math.log10(valore));
  const f = valore / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
}

/** CSV compatibile con Excel italiano (separatore ";", BOM UTF-8). */
export function creaCsv(intestazioni, righe) {
  const cella = (v) => {
    if (v == null) return '';
    const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [intestazioni, ...righe].map((r) => r.map(cella).join(';')).join('\r\n');
}
