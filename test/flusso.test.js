import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estraiRigheDocx } from '../src/lib/docx.js';
import { analizzaConteggio, anomalieDuplicatiEsterni } from '../src/lib/parser.js';
import { calcolaRiepilogo, euro, creaCsv, passoTondo } from '../src/lib/calcoli.js';
import { creaDemoStore } from '../src/data/demoStore.js';
import { ESEMPI, creaDocx } from './esempi.js';

async function importa(store, mese) {
  const dati = await store.caricaTutto();
  const righe = await estraiRigheDocx(await creaDocx(ESEMPI[mese]));
  const a = analizzaConteggio(righe, { nomeFile: `Conteggi_${mese}_2026.docx`, persone: dati.persone });
  a.anomalie.push(...anomalieDuplicatiEsterni(a, dati.giornate.filter((g) => g.mese !== a.mese)));
  const ris = await store.importa({ ...a, testo_originale: a.testo.join('\n') }, false);
  return { a, ris };
}

test('flusso completo: importazione, approvazioni, riepilogo e costi', async () => {
  const store = creaDemoStore({ persistente: false });
  for (const m of ['Luglio', 'Agosto', 'Settembre', 'Ottobre']) await importa(store, m);

  let dati = await store.caricaTutto();
  // Agosto (file d'esempio) contiene 17/07 e 21/07 di Ale, già presenti a luglio: segnalati come doppioni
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
  assert.equal(r.totali.spese, 2330.5);
  assert.equal(r.totali.manodopera, 13 * 200);
  // Franci e Ragazzi sono disattivati: le loro giornate (5) non si importano
  assert.equal(r.totali.giornate, 20.5);
  assert.deepEqual(r.mesi.map((m) => m.mese), ['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01']);
  assert.equal(r.persone.find((p) => p.nome === 'Oliviero').giornate, 2.5);
  assert.ok(r.tariffeMancanti.includes('Davide'));
  assert.equal(r.categorie[0].categoria, 'Materiali');
});

test('nome sconosciuto: nuova persona creata e ricordata per i file successivi', async () => {
  const store = creaDemoStore({ persistente: false });
  const p = (await store.caricaTutto()).persone;
  const a = analizzaConteggio(['DESCRIZIONE:', '03/11/2026 Ale/Gino 1g', '04/11/2026 Gino 1/2g'], { nomeFile: 'Conteggi_Novembre_2026.docx', persone: p });
  await store.importa(a, false);
  let dati = await store.caricaTutto();
  const prima = dati.anomalie.find((x) => x.tipo === 'persona_sconosciuta');
  await store.approva(prima.id, { azione: 'associa_persona', nome: 'Gino', nome_norm: 'gino', nuova_persona: 'Gino' });
  dati = await store.caricaTutto();
  const gino = dati.persone.find((x) => x.nome === 'Gino');
  assert.deepEqual(gino.alias, ['gino']);
  assert.equal(dati.giornate.filter((g) => g.persona_id === gino.id).length, 2);
  assert.ok(dati.anomalie.every((x) => x.stato !== 'aperta' || x.tipo !== 'persona_sconosciuta'));
  // il mese successivo "Gino" viene riconosciuto da solo
  const b = analizzaConteggio(['DESCRIZIONE:', '01/12/2026 Gino 1g'], { nomeFile: 'Conteggi_Dicembre_2026.docx', persone: dati.persone });
  assert.equal(b.giornate[0].persona_id, gino.id);
});

test('formati: euro, CSV per Excel, assi del grafico', () => {
  assert.equal(euro(4200), '4.200,00 €');
  assert.equal(passoTondo(528.75), 1000);
  assert.equal(passoTondo(240), 250);
  const csv = creaCsv(['A', 'B'], [['x;y', 1.5]]);
  assert.ok(csv.startsWith('﻿A;B'));
  assert.ok(csv.includes('"x;y";1,5'));
});
