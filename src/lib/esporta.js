// Esportazione completa del cantiere in un file Excel (un foglio per argomento).
import { etichettaMese, formattaData } from './parser.js';
import { nomePersona } from './calcoli.js';
import { calcolaSoci, importoPagamento } from './soci.js';
import { NOME_CANTIERE } from '../config.js';

const num = (n) => Math.round((Number(n) || 0) * 100) / 100;
const perData = (a, b) => (a.data || a.mese || '').localeCompare(b.data || b.mese || '');

/** Ritorna l'elenco dei fogli (dati puri, senza dipendenze dal browser). */
export function fogliCantiere(dati, riepilogo, oggi = new Date()) {
  const r = riepilogo;
  const pb = new Map((dati.persone || []).map((p) => [p.id, p]));
  const colMesi = r.mesi.map((m) => m.mese);
  const titolo = (t) => `${t} · ${NOME_CANTIERE} · al ${oggi.toLocaleDateString('it-IT')}`;
  const fogli = [];

  fogli.push({
    nome: 'Riepilogo', titolo: titolo('Riepilogo per mese'),
    colonne: [{ titolo: 'Mese', larghezza: 18 }, { titolo: 'Giornate', tipo: 'giornate' }, { titolo: 'Manodopera', tipo: 'euro', larghezza: 16 }, { titolo: 'Spese', tipo: 'euro', larghezza: 16 }, { titolo: 'Totale', tipo: 'euro', larghezza: 16 }],
    righe: r.mesi.map((m) => [etichettaMese(m.mese), m.giornate, m.manodopera, m.spese, m.totale]),
    totale: ['TOTALE', r.totali.giornate, r.totali.manodopera, r.totali.spese, r.totali.totale],
  });

  fogli.push({
    nome: 'Giornate per persona', titolo: titolo('Giornate per persona'),
    colonne: [{ titolo: 'Persona', larghezza: 22 }, ...colMesi.map((m) => ({ titolo: etichettaMese(m), tipo: 'giornate' })), { titolo: 'Totale', tipo: 'giornate' }, { titolo: 'Tariffa / giorno', tipo: 'euro', larghezza: 16 }, { titolo: 'Costo', tipo: 'euro', larghezza: 16 }],
    righe: r.persone.map((p) => [p.nome, ...colMesi.map((m) => p.perMese.get(m) || null), p.giornate, p.tariffa || null, p.costo]),
    totale: ['TOTALE', ...colMesi.map((m) => r.mesi.find((x) => x.mese === m)?.giornate || null), r.totali.giornate, null, r.totali.manodopera],
  });

  const giornate = [...(dati.giornate || [])].sort(perData);
  fogli.push({
    nome: 'Giornate', titolo: titolo('Giornate di lavoro'),
    colonne: [{ titolo: 'Mese conteggio', larghezza: 16 }, { titolo: 'Data', larghezza: 12 }, { titolo: 'Persona', larghezza: 20 }, { titolo: 'Giornate', tipo: 'giornate' }, { titolo: 'Tariffa / giorno', tipo: 'euro', larghezza: 16 }, { titolo: 'Costo', tipo: 'euro', larghezza: 14 }, { titolo: 'Note', larghezza: 24 }, { titolo: 'Riga originale', larghezza: 40 }],
    righe: giornate.map((g) => {
      const t = Number(pb.get(g.persona_id)?.tariffa_giornaliera) || 0;
      return [etichettaMese(g.mese), formattaData(g.data), nomePersona(g, pb), num(g.quantita), t || null, num(g.quantita * t), g.note || '', (g.riga_originale || '').replace(/\s{2,}/g, ' ')];
    }),
    totale: ['TOTALE', '', '', r.totali.giornate, null, r.totali.manodopera, '', ''],
  });

  const spese = [...(dati.spese || [])].sort(perData);
  fogli.push({
    nome: 'Spese', titolo: titolo('Spese'),
    colonne: [{ titolo: 'Mese', larghezza: 16 }, { titolo: 'Data', larghezza: 12 }, { titolo: 'Descrizione', larghezza: 34 }, { titolo: 'Categoria', larghezza: 24 }, { titolo: 'Importo', tipo: 'euro', larghezza: 14 }, { titolo: 'Note', larghezza: 24 }],
    righe: spese.map((s) => [etichettaMese(s.mese), s.data ? formattaData(s.data) : '', s.descrizione, s.categoria || '', num(s.importo), s.note || '']),
    totale: ['TOTALE', '', '', '', r.totali.spese, ''],
  });

  fogli.push({
    nome: 'Spese per categoria', titolo: titolo('Spese per categoria'),
    colonne: [{ titolo: 'Categoria', larghezza: 26 }, ...colMesi.map((m) => ({ titolo: etichettaMese(m), tipo: 'euro', larghezza: 15 })), { titolo: 'Totale', tipo: 'euro', larghezza: 15 }, { titolo: '%', tipo: 'percento', larghezza: 8 }],
    righe: r.categorie.map((c) => [c.categoria, ...colMesi.map((m) => c.perMese.get(m) || null), num(c.totale), r.totali.spese ? c.totale / r.totali.spese : null]),
    totale: ['TOTALE', ...colMesi.map((m) => r.mesi.find((x) => x.mese === m)?.spese || null), r.totali.spese, null],
  });

  const s = calcolaSoci(dati);
  const soci = s.soci.filter((x) => x.socio || x.pagateEuro || x.ricevuteEuro);
  const c = s.conguaglio;
  if (c.conti.length >= 2 && c.valore) {
    const q = num(c.quotaEuro);
    fogli.push({
      nome: 'Dare e avere', titolo: titolo(`Dare e avere tra soci · ${c.valore} € a giornata = ${c.numeroSoci} quote da ${q} €`),
      colonne: [{ titolo: 'Socio', larghezza: 30 }, { titolo: 'Lavorate', tipo: 'giornate' }, { titolo: 'Da ricevere', tipo: 'euro', larghezza: 14 }, { titolo: 'Da dare', tipo: 'euro', larghezza: 14 }, { titolo: 'Spettanza', tipo: 'euro', larghezza: 14 }, { titolo: 'Già ricevuti', tipo: 'euro', larghezza: 14 }, { titolo: 'Già pagati', tipo: 'euro', larghezza: 14 }, { titolo: 'Da ricevere (+) / da pagare (−)', tipo: 'euro', larghezza: 30 }],
      righe: [
        ...c.conti.map((x) => [x.nome, x.lavorate, x.daRicevere, x.daDare, x.spettanza, x.ricevuteEuro, x.pagateEuro, x.residuo]),
        [], [`Coppia per coppia (prima dei pagamenti): ${q} € per ogni giornata dell'altro`],
        ...c.perCoppia.flatMap((p) => [
          [`${p.a} deve a ${p.b}`, p.giornateB, null, null, null, null, null, p.aDeveAb],
          [`${p.b} deve a ${p.a}`, p.giornateA, null, null, null, null, null, p.bDeveAa],
          [p.paga ? `Netto: ${p.paga} → ${p.riceve}` : `${p.a} e ${p.b} sono pari`, null, null, null, null, null, null, p.euro],
        ]),
        [], ['Per chiudere i conti (compensando)'],
        ...c.saldare.map((x) => [`${x.da} paga ad ${x.a}`, null, null, null, null, null, null, x.euro]),
      ],
    });
  }
  if (soci.length) {
    fogli.push({
      nome: 'Soci', titolo: titolo('Soci · pagamenti tra soci'),
      colonne: [{ titolo: 'Socio', larghezza: 18 }, { titolo: 'Giornate lavorate', tipo: 'giornate', larghezza: 17 }, { titolo: '€ pagati ad altri', tipo: 'euro', larghezza: 16 }, { titolo: '€ ricevuti', tipo: 'euro', larghezza: 14 }, { titolo: 'Ricevuti − pagati', tipo: 'euro', larghezza: 18 }],
      righe: soci.map((x) => [x.nome, x.lavorate, x.pagateEuro, x.ricevuteEuro, x.saldo]),
    });
    fogli.push({
      nome: 'Pagamenti soci', titolo: titolo('Registro pagamenti tra soci'),
      colonne: [{ titolo: 'Data', larghezza: 12 }, { titolo: 'Chi paga', larghezza: 16 }, { titolo: 'A chi', larghezza: 16 }, { titolo: 'Importo', tipo: 'euro', larghezza: 14 }, { titolo: 'Note', larghezza: 30 }],
      righe: [...s.pagamenti].sort(perData).map((p) => [formattaData(p.data), pb.get(p.da_persona_id)?.nome || '?', pb.get(p.a_persona_id)?.nome || '?', importoPagamento(p), p.note || '']),
      totale: s.pagamenti.length ? ['TOTALE', '', '', s.totaleEuro, ''] : null,
    });
  }
  return fogli;
}
