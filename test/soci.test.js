import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcolaSoci, importoPagamento } from '../src/lib/soci.js';
import { creaDemoStore } from '../src/data/demoStore.js';

const persone = [
  { id: 'ale', nome: 'Ale', socio: true },
  { id: 'oli', nome: 'Oliviero', socio: true },
  { id: 'dav', nome: 'Davide', socio: true },
  { id: 'besa', nome: 'Besa', socio: false },
];
const giornate = [
  { persona_id: 'ale', data: '2026-07-01', quantita: 1 },
  { persona_id: 'ale', data: '2026-08-01', quantita: 0.5 },
  { persona_id: 'oli', data: '2026-07-10', quantita: 0.5 },
  { persona_id: 'besa', data: '2026-08-19', quantita: 1 },
];
const pagamenti = [
  { id: 1, data: '2026-11-01', da_persona_id: 'oli', a_persona_id: 'ale', importo: 300 },
  { id: 2, data: '2026-11-15', da_persona_id: 'oli', a_persona_id: 'ale', importo: 50 },
  { id: 3, data: '2026-11-20', da_persona_id: 'dav', a_persona_id: 'ale', importo: 180 },
];

test('importo del pagamento in euro, arrotondato al centesimo', () => {
  assert.equal(importoPagamento({ importo: '120.456' }), 120.46);
  assert.equal(importoPagamento({}), 0);
});

test('saldo per socio e per coppia', () => {
  const r = calcolaSoci({ persone, giornate, pagamenti });
  const s = Object.fromEntries(r.soci.map((x) => [x.nome, x]));
  assert.deepEqual(Object.keys(s).sort(), ['Ale', 'Davide', 'Oliviero']); // Besa non è socio
  assert.equal(s.Ale.lavorate, 1.5);
  assert.equal(s.Ale.ricevuteEuro, 530);
  assert.equal(s.Ale.saldo, 530);
  assert.equal(s.Oliviero.pagateEuro, 350);
  assert.equal(s.Oliviero.saldo, -350);
  assert.equal(s.Davide.saldo, -180);
  assert.equal(r.totaleEuro, 530);
  assert.deepEqual(r.coppie.map((c) => [c.da, c.a, c.euro, c.pagamenti]), [['Oliviero', 'Ale', 350, 2], ['Davide', 'Ale', 180, 1]]);
  assert.equal(r.pagamenti[0].id, 3); // più recente in cima
});

test('filtro per periodo', () => {
  const r = calcolaSoci({ persone, giornate, pagamenti }, { da: '2026-11-10', a: '2026-11-30' });
  assert.equal(r.totaleEuro, 230);
  assert.equal(r.soci.find((x) => x.nome === 'Ale').lavorate, 0);
});

test('demo: registrazione, modifica ed eliminazione di un pagamento', async () => {
  const store = creaDemoStore({ persistente: false });
  let d = await store.caricaTutto();
  const ale = d.persone.find((p) => p.nome === 'Ale');
  const oli = d.persone.find((p) => p.nome === 'Oliviero');
  assert.ok(ale.socio && oli.socio);
  await store.salvaImpostazione('valore_giornata_soci', 120);
  await store.salvaPagamento({ data: '2026-12-01', da_persona_id: oli.id, a_persona_id: ale.id, importo: 240 });
  await assert.rejects(store.salvaPagamento({ data: '2026-12-01', da_persona_id: ale.id, a_persona_id: ale.id, importo: 120 }), /diverse/);
  d = await store.caricaTutto();
  assert.equal(d.impostazioni.valore_giornata_soci, 120);
  assert.equal(d.pagamenti.length, 1);
  await store.salvaPagamento({ ...d.pagamenti[0], importo: 180 });
  d = await store.caricaTutto();
  assert.equal(calcolaSoci(d).totaleEuro, 180);
  await store.eliminaPagamento(d.pagamenti[0].id);
  assert.equal((await store.caricaTutto()).pagamenti.length, 0);
});

test('dare e avere: parti uguali, al netto dei pagamenti fatti', () => {
  // giornate reali luglio-ottobre: Ale 35,5 · Davide 6 · Oliviero 5,5 (totale 47)
  const gg = [
    { persona_id: 'ale', data: '2026-07-01', quantita: 35.5 },
    { persona_id: 'dav', data: '2026-07-01', quantita: 6 },
    { persona_id: 'oli', data: '2026-07-01', quantita: 5.5 },
  ];
  const base = { persone, giornate: gg, impostazioni: { valore_giornata_soci: 150 } };
  let c = calcolaSoci({ ...base, pagamenti: [] }).conguaglio;
  const n = (r, nome) => r.conti.find((x) => x.nome === nome).residuo;
  assert.equal(n(c, 'Ale'), 2975);
  assert.equal(n(c, 'Davide'), -1450);
  assert.equal(n(c, 'Oliviero'), -1525);
  assert.deepEqual(c.saldare.map((s) => [s.da, s.a, s.euro]), [['Oliviero', 'Ale', 1525], ['Davide', 'Ale', 1450]]);

  // regola 150 € = 3 quote da 50 €: Ale riceve 100 € netti per ogni sua giornata
  const ale = c.conti.find((x) => x.nome === 'Ale');
  assert.equal(c.quotaEuro, 50);
  assert.equal(ale.daRicevere, 3550); // 35,5 × 50 × 2
  assert.equal(ale.daDare, 575); // (6 + 5,5) × 50
  // coppia per coppia, prima di compensare
  const cp = Object.fromEntries(c.perCoppia.map((p) => [`${p.a}-${p.b}`, p]));
  assert.deepEqual([cp['Ale-Davide'].paga, cp['Ale-Davide'].riceve, cp['Ale-Davide'].euro], ['Davide', 'Ale', 1475]);
  assert.deepEqual([cp['Ale-Oliviero'].paga, cp['Ale-Oliviero'].euro], ['Oliviero', 1500]);
  assert.deepEqual([cp['Davide-Oliviero'].paga, cp['Davide-Oliviero'].riceve, cp['Davide-Oliviero'].euro], ['Oliviero', 'Davide', 25]);

  // Oliviero ha già pagato 600 € ad Ale
  c = calcolaSoci({ ...base, pagamenti: [{ data: '2026-12-01', da_persona_id: 'oli', a_persona_id: 'ale', importo: 600 }] }).conguaglio;
  assert.equal(n(c, 'Ale'), 2375);
  assert.equal(n(c, 'Oliviero'), -925);
  assert.equal(n(c, 'Davide'), -1450);
  assert.ok(Math.abs(c.conti.reduce((t, x) => t + x.residuo, 0)) < 0.02);
});
