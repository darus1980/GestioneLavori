import { test as testBase } from 'node:test';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { estraiRigheDocx, paragrafiDaXml } from '../src/lib/docx.js';
import { calcolaRiepilogo } from '../src/lib/calcoli.js';
import { creaDemoStore } from '../src/data/demoStore.js';
import {
  analizzaConteggio, anomalieDuplicatiEsterni, PERSONE_PREDEFINITE, meseDaNomeFile,
  parseImporto, categoriaSpesa, formattaGiorni,
} from '../src/lib/parser.js';

// Test sui file reali dei conteggi: girano solo se presenti in test/fixtures-locali/
// (cartella esclusa da git perché contiene dati personali).
const presenti = existsSync(new URL('./fixtures-locali/Conteggi_Luglio_2026.docx', import.meta.url));
const test = presenti ? testBase : testBase.skip;

const persone = PERSONE_PREDEFINITE.map((p, i) => ({ ...p, attiva: true, id: `p${i}` }));
const fixture = (m) => new URL(`./fixtures-locali/Conteggi_${m}_2026.docx`, import.meta.url);

async function analizza(mese) {
  const righe = await estraiRigheDocx(readFileSync(fixture(mese)));
  return analizzaConteggio(righe, { nomeFile: `Conteggi_${mese}_2026.docx`, persone });
}
const totali = (a) => Object.fromEntries(Object.values(a.totali_calcolati).map((t) => [t.nome, t.quantita]));
const sommaSpese = (a) => a.spese.reduce((s, x) => s + x.importo, 0);

test('Luglio: totali e spese coincidono con quelli scritti', async () => {
  const a = await analizza('Luglio');
  assert.equal(a.mese, '2026-07-01');
  assert.deepEqual(totali(a), { Ale: 10, 'Oliviero': 1.5, Franci: 1.5, Ragazzi: 2 });
  assert.equal(a.anomalie.length, 0);
  assert.equal(sommaSpese(a), 1065);
  const ragazzi = a.giornate.find((g) => g.persona_nome === 'Ragazzi');
  assert.equal(ragazzi.note, '2 persone');
});

test('Agosto: date di luglio segnalate con proposta di correzione ad agosto', async () => {
  const a = await analizza('Agosto');
  assert.deepEqual(totali(a), { Ale: 6, Franci: 1, Davide: 0.5, Besa: 3 });
  const mesi = a.anomalie.filter((x) => x.tipo === 'mese_diverso');
  assert.equal(mesi.length, 5);
  assert.ok(mesi.every((x) => x.proposta.azione === 'cambia_data' && x.proposta.nuova_data.startsWith('2026-08-')));
  // i dati restano come scritti finché non si approva
  assert.ok(a.giornate.some((g) => g.data === '2026-07-17'));
});

test('Settembre: anno 2016, quantità individuale e giorno a cavallo del mese', async () => {
  const a = await analizza('Settembre');
  assert.deepEqual(totali(a), { Ale: 10.5, Leo: 1, Davide: 3, Franci: 0.5 });
  const anno = a.anomalie.find((x) => x.tipo === 'anno_errato');
  assert.equal(anno.proposta.nuova_data, '2026-09-02');
  assert.equal(anno.proposta.giornate.length, 2);
  const cavallo = a.anomalie.find((x) => x.tipo === 'mese_diverso');
  assert.equal(cavallo.gravita, 'info');
  assert.equal(cavallo.proposta.azione, 'nessuna');
  const fra = a.giornate.find((g) => g.persona_nome === 'Franci');
  assert.equal(fra.quantita, 0.5);
  assert.equal(sommaSpese(a), 2115);
});

test('Ottobre: totali scritti diversi dalle righe', async () => {
  const a = await analizza('Ottobre');
  assert.deepEqual(totali(a), { Ale: 9, Davide: 2.5, 'Oliviero': 4 });
  const diff = a.anomalie.filter((x) => x.tipo === 'totale_diverso');
  assert.equal(diff.length, 2);
  assert.ok(diff.some((d) => d.proposta.persona === 'Davide' && d.proposta.scritto === 1.5 && d.proposta.calcolato === 2.5));
  assert.equal(sommaSpese(a), 870);
});

test('duplicati tra mesi diversi', async () => {
  const a = await analizza('Agosto');
  const ale = persone.find((p) => p.nome === 'Ale');
  const esistenti = [{ persona_id: ale.id, data: '2026-07-17', mese: '2026-07-01' }];
  const dup = anomalieDuplicatiEsterni(a, esistenti);
  assert.equal(dup.length, 1);
  assert.equal(dup[0].proposta.azione, 'rimuovi_giornate');
});

async function importa(store, mese) {
  const dati = await store.caricaTutto();
  const righe = await estraiRigheDocx(readFileSync(new URL(`./fixtures-locali/Conteggi_${mese}_2026.docx`, import.meta.url)));
  const a = analizzaConteggio(righe, { nomeFile: `Conteggi_${mese}_2026.docx`, persone: dati.persone });
  a.anomalie.push(...anomalieDuplicatiEsterni(a, dati.giornate.filter((g) => g.mese !== a.mese)));
  const ris = await store.importa({ ...a, testo_originale: a.testo.join('\n') }, false);
  return { a, ris };
}

test('file reali — flusso completo: importazione, approvazioni, riepilogo e costi', async () => {
  const store = creaDemoStore({ persistente: false });
  for (const m of ['Luglio', 'Agosto', 'Settembre', 'Ottobre']) await importa(store, m);

  let dati = await store.caricaTutto();
  // Agosto contiene 17/07 e 21/07 di Ale, già presenti a luglio: segnalati come doppioni
  const doppioni = dati.anomalie.filter((x) => x.tipo === 'duplicato');
  assert.equal(doppioni.length, 2);

  // approvando le date di agosto i doppioni vengono superati automaticamente
  for (const x of dati.anomalie.filter((y) => y.tipo === 'mese_diverso' && y.proposta.azione === 'cambia_data')) {
    await store.approva(x.id);
  }
  dati = await store.caricaTutto();
  assert.ok(dati.anomalie.filter((x) => x.tipo === 'duplicato').every((x) => x.stato === 'superata'));
  assert.ok(!dati.giornate.some((g) => g.mese === '2026-08-01' && g.data.startsWith('2026-07')));

  // ripetere l'importazione dello stesso mese senza "sostituisci" è bloccato
  await assert.rejects(importa(store, 'Luglio'), /già stato importato/);

  // tariffe e riepilogo
  const ale = dati.persone.find((p) => p.nome === 'Ale');
  await store.salvaPersona({ ...ale, tariffa_giornaliera: 200 });
  dati = await store.caricaTutto();
  const r = calcolaRiepilogo(dati);
  assert.equal(r.totali.spese, 4200);
  assert.equal(r.totali.manodopera, 35.5 * 200);
  // Franci (3g) e Ragazzi (2g) sono disattivati: le loro giornate non si importano
  assert.equal(r.totali.giornate, 51);
  assert.ok(!r.persone.some((p) => (p.nome === 'Franci' || p.nome === 'Ragazzi') && p.giornate > 0));
  assert.equal(dati.anomalie.filter((x) => x.tipo === 'persona_esclusa').length, 4);
  assert.ok(!dati.anomalie.some((x) => x.tipo === 'totale_diverso' && /Franci|Ragazzi/.test(x.messaggio)));
  assert.deepEqual(r.mesi.map((m) => m.mese), ['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01']);
  assert.equal(r.persone.find((p) => p.nome === 'Oliviero').giornate, 5.5);
  assert.ok(r.tariffeMancanti.includes('Davide'));
  assert.equal(r.categorie[0].categoria, 'Smaltimento macerie');
});

