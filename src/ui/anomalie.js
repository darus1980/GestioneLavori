import { h } from './dom.js';
import { vistaAnomalia } from './anomalia.js';
import { etichettaMese } from '../lib/parser.js';

let filtro = 'aperta';

export function vistaAnomalie(app) {
  const meseDi = new Map(app.dati.importazioni.map((i) => [i.id, i.mese]));
  const tutte = [...app.dati.anomalie].sort((a, b) => (meseDi.get(a.importazione_id) || '').localeCompare(meseDi.get(b.importazione_id) || '') || a.created_at.localeCompare(b.created_at));
  const conteggio = (s) => tutte.filter((a) => (s === 'tutte' ? true : s === 'chiuse' ? a.stato !== 'aperta' : a.stato === s)).length;
  const visibili = tutte.filter((a) => (filtro === 'tutte' ? true : filtro === 'chiuse' ? a.stato !== 'aperta' : a.stato === filtro));
  const gruppi = new Map();
  for (const a of visibili) {
    const m = meseDi.get(a.importazione_id) || '';
    if (!gruppi.has(m)) gruppi.set(m, []);
    gruppi.get(m).push(a);
  }
  const tab = (valore, testo) => h('button', {
    class: `tab ${filtro === valore ? 'attivo' : ''}`, 'aria-pressed': String(filtro === valore),
    onclick: () => { filtro = valore; app.ridisegna(); },
  }, `${testo} (${conteggio(valore)})`);

  return h('section', { class: 'pila' },
    h('h2', 'Segnalazioni'),
    h('p', { class: 'muto' }, 'Differenze e possibili errori trovati nei file. I dati restano come scritti nel file finché un amministratore non approva la correzione proposta.'),
    h('div', { class: 'tabs', role: 'group', 'aria-label': 'Filtra segnalazioni' }, tab('aperta', 'Da verificare'), tab('chiuse', 'Gestite'), tab('tutte', 'Tutte')),
    !visibili.length && h('div', { class: 'vuoto-piccolo' }, filtro === 'aperta' ? '✓ Nessuna segnalazione da verificare.' : 'Nessuna segnalazione.'),
    [...gruppi.entries()].map(([m, elenco]) => h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', m ? etichettaMese(m) : 'Senza mese'), m && h('a', { href: `#/mesi/${m.slice(0, 7)}` }, 'Apri il mese →')),
      h('div', { class: 'pila-piccola' }, elenco.map((a) => vistaAnomalia(a, { persone: app.dati.persone, isAdmin: app.isAdmin, ...app.azioniAnomalia(a) }))))),
  );
}
