import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { creaXlsx } from '../src/lib/xlsx.js';
import { fogliCantiere } from '../src/lib/esporta.js';
import { calcolaRiepilogo } from '../src/lib/calcoli.js';

const dati = {
  persone: [{ id: 'a', nome: 'Ale', socio: true, tariffa_giornaliera: 100 }, { id: 'o', nome: 'Oliviero', socio: true, tariffa_giornaliera: 0 }],
  importazioni: [{ id: 'i1', mese: '2026-07-01' }],
  giornate: [
    { persona_id: 'a', mese: '2026-07-01', data: '2026-07-01', quantita: 1, riga_originale: '01/07/2026   Ale   1g' },
    { persona_id: 'o', mese: '2026-07-01', data: '2026-07-02', quantita: 0.5 },
  ],
  spese: [{ mese: '2026-07-01', descrizione: 'Ferramenta & <viti>', categoria: 'Materiali', importo: 100 }],
  anomalie: [],
  pagamenti: [{ data: '2026-12-01', da_persona_id: 'o', a_persona_id: 'a', importo: 300, note: 'bonifico' }],
};

test('fogli: tutti gli argomenti, totali coerenti', () => {
  const f = fogliCantiere(dati, calcolaRiepilogo(dati), new Date('2026-12-06'));
  assert.deepEqual(f.map((x) => x.nome), ['Riepilogo', 'Giornate per persona', 'Giornate', 'Spese', 'Spese per categoria', 'Soci', 'Pagamenti soci']);
  const riep = f[0];
  assert.deepEqual(riep.totale, ['TOTALE', 1.5, 100, 100, 200]);
  const pag = f.find((x) => x.nome === 'Pagamenti soci');
  assert.deepEqual(pag.righe[0], ['01/12/2026', 'Oliviero', 'Ale', 300, 'bonifico']);
  const soci = f.find((x) => x.nome === 'Soci');
  assert.deepEqual(soci.righe.find((r) => r[0] === 'Ale'), ['Ale', 1, 0, 300, 300]);
});

test('xlsx valido: fogli, numeri come numeri, testo con caratteri speciali', async () => {
  const f = fogliCantiere(dati, calcolaRiepilogo(dati));
  const bytes = await creaXlsx(f, 'uint8array');
  const zip = await JSZip.loadAsync(bytes);
  const wb = await zip.file('xl/workbook.xml').async('string');
  assert.equal((wb.match(/<sheet /g) || []).length, 7);
  const spese = await zip.file('xl/worksheets/sheet4.xml').async('string');
  assert.match(spese, /Ferramenta &amp; &lt;viti&gt;/);
  assert.match(spese, /<c r="E4" s="2"><v>100<\/v><\/c>/);
  assert.ok(zip.file('xl/styles.xml'));
});

test('foglio "Dare e avere" quando il valore della giornata è impostato', () => {
  const d = { ...dati, impostazioni: { valore_giornata_soci: 150 } };
  const f = fogliCantiere(d, calcolaRiepilogo(d));
  const da = f.find((x) => x.nome === 'Dare e avere');
  assert.ok(da);
  // 2 soci: quota 75 €. Ale 1g → riceve 75, dà 0,5 × 75 = 37,5 → +37,50 €, meno 300 € già ricevuti
  assert.deepEqual(da.righe[0], ['Ale', 1, 75, 37.5, 37.5, 300, 0, -262.5]);
  assert.ok(da.righe.some((r) => r[0] === 'Netto: Oliviero → Ale' && r[7] === 37.5));
});
