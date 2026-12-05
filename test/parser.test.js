import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estraiRigheDocx, paragrafiDaXml } from '../src/lib/docx.js';
import {
  analizzaConteggio, anomalieDuplicatiEsterni, PERSONE_PREDEFINITE, meseDaNomeFile,
  parseImporto, categoriaSpesa, formattaGiorni,
} from '../src/lib/parser.js';
import { ESEMPI, creaDocx } from './esempi.js';

const persone = PERSONE_PREDEFINITE.map((p, i) => ({ ...p, attiva: true, id: `p${i}` }));

async function analizza(mese) {
  const righe = await estraiRigheDocx(await creaDocx(ESEMPI[mese]));
  return analizzaConteggio(righe, { nomeFile: `Conteggi_${mese}_2026.docx`, persone });
}
const totali = (a) => Object.fromEntries(Object.values(a.totali_calcolati).map((t) => [t.nome, t.quantita]));
const sommaSpese = (a) => a.spese.reduce((s, x) => s + x.importo, 0);

test('utilità: importi, mesi, categorie, giorni', () => {
  assert.equal(parseImporto('1.234,56'), 1234.56);
  assert.equal(parseImporto('50,00'), 50);
  assert.equal(parseImporto('1.500'), 1500);
  assert.deepEqual(meseDaNomeFile('Conteggi_Ottobre_2026.docx'), { mese: 10, anno: 2026 });
  assert.equal(meseDaNomeFile('documento.docx'), null);
  assert.equal(categoriaSpesa('Camion macerie'), 'Smaltimento macerie');
  assert.equal(categoriaSpesa('Betomiera + cariola'), 'Noleggio e attrezzatura');
  assert.equal(categoriaSpesa('Qualcosa di strano'), 'Altro');
  assert.equal(formattaGiorni(10.5), '10 ½g');
  assert.equal(formattaGiorni(0.5), '½g');
});

test('docx: paragrafi annidati, tab e fallback', () => {
  const xml = '<w:body><w:p><w:r><w:t>01/07/2026</w:t><w:tab/><w:t>Ale &amp; Leo</w:t></w:r></w:p>'
    + '<w:p><mc:AlternateContent><mc:Choice><w:txbxContent><w:p><w:r><w:t>Box</w:t></w:r></w:p></w:txbxContent></mc:Choice>'
    + '<mc:Fallback><w:p><w:r><w:t>Box</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent></w:p></w:body>';
  assert.deepEqual(paragrafiDaXml(xml), ['01/07/2026    Ale & Leo', 'Box', '']);
});

test('Luglio: gruppi, coppia Mamma e Papà, totali coincidenti', async () => {
  const a = await analizza('Luglio');
  assert.equal(a.mese, '2026-07-01');
  assert.deepEqual(totali(a), { Ale: 4.5, 'Oliviero': 1.5, Franci: 1.5, Ragazzi: 2 });
  assert.equal(a.anomalie.length, 0);
  assert.equal(sommaSpese(a), 1350.5);
  assert.equal(a.giornate.find((g) => g.persona_nome === 'Ragazzi').note, '2 persone');
  // l'intestazione della ditta viene ignorata
  assert.ok(!a.giornate.some((g) => /ditta/i.test(g.nome_originale)));
});

test('Agosto: date di luglio segnalate con proposta di correzione, dati non modificati', async () => {
  const a = await analizza('Agosto');
  assert.deepEqual(totali(a), { Ale: 3, Franci: 1, Davide: 0.5, Besa: 1 });
  const mesi = a.anomalie.filter((x) => x.tipo === 'mese_diverso');
  assert.equal(mesi.length, 2);
  assert.deepEqual(mesi.map((x) => x.proposta.nuova_data), ['2026-08-17', '2026-08-21']);
  assert.equal(mesi[1].proposta.giornate.length, 2); // Ale e Besa
  assert.ok(a.giornate.some((g) => g.data === '2026-07-17'));
});

test('Settembre: anno 2016, quantità individuale e giorno a cavallo del mese', async () => {
  const a = await analizza('Settembre');
  assert.deepEqual(totali(a), { Ale: 3, Leo: 1, Davide: 1, Franci: 0.5 });
  const anno = a.anomalie.find((x) => x.tipo === 'anno_errato');
  assert.equal(anno.proposta.nuova_data, '2026-09-02');
  const cavallo = a.anomalie.find((x) => x.tipo === 'mese_diverso');
  assert.equal(cavallo.gravita, 'info');
  assert.equal(cavallo.proposta.azione, 'nessuna');
  assert.equal(a.anomalie.length, 2);
});

test('Ottobre: totali scritti diversi dalle righe', async () => {
  const a = await analizza('Ottobre');
  assert.deepEqual(totali(a), { Ale: 2.5, Davide: 1.5, 'Oliviero': 1 });
  const diff = a.anomalie.filter((x) => x.tipo === 'totale_diverso');
  assert.equal(diff.length, 2);
  assert.ok(diff.some((d) => d.proposta.persona === 'Davide' && d.proposta.scritto === 1 && d.proposta.calcolato === 1.5));
  assert.ok(diff.some((d) => d.proposta.persona === 'Oliviero' && d.proposta.scritto === 2 && d.proposta.calcolato === 1));
});

test('persona sconosciuta, quantità mancante e riga spesa senza importo', () => {
  const righe = ['DESCRIZIONE:', '03/11/2026  Ale/Gino   1g', '04/11/2026 Ale', 'SPESE MATERIALE', 'Chiodi 12,50€', 'Nota a margine'];
  const a = analizzaConteggio(righe, { nomeFile: 'Conteggi_Novembre_2026.docx', persone });
  const sconosciuta = a.anomalie.find((x) => x.tipo === 'persona_sconosciuta');
  assert.equal(sconosciuta.proposta.azione, 'associa_persona');
  assert.equal(sconosciuta.proposta.nome, 'Gino');
  assert.ok(a.anomalie.some((x) => x.tipo === 'quantita_mancante'));
  assert.ok(a.anomalie.some((x) => x.tipo === 'riga_non_riconosciuta'));
  assert.equal(a.spese[0].importo, 12.5);
});

test('data non valida e doppione nello stesso file', () => {
  const righe = ['DESCRIZIONE:', '31/11/2026 Ale 1g', '05/11/2026 Ale 1g', '05/11/2026 Ale 1/2g'];
  const a = analizzaConteggio(righe, { nomeFile: 'Conteggi_Novembre_2026.docx', persone });
  assert.ok(a.anomalie.some((x) => x.tipo === 'data_non_valida' && x.gravita === 'errore'));
  const dup = a.anomalie.find((x) => x.tipo === 'duplicato');
  assert.equal(dup.proposta.azione, 'rimuovi_giornate');
  assert.equal(a.giornate.length, 2);
});

test('mese ricavato dalle date se il nome del file non lo indica', () => {
  const a = analizzaConteggio(['DESCRIZIONE:', '03/11/2026 Ale 1g', '04/11/2026 Ale 1g'], { nomeFile: 'scansione.docx', persone });
  assert.equal(a.mese, '2026-11-01');
  assert.equal(a.fonte_mese, 'date nel documento');
});

test('duplicati tra mesi diversi', async () => {
  const a = await analizza('Agosto');
  const ale = persone.find((p) => p.nome === 'Ale');
  const dup = anomalieDuplicatiEsterni(a, [{ persona_id: ale.id, data: '2026-07-17', mese: '2026-07-01' }]);
  assert.equal(dup.length, 1);
  assert.equal(dup[0].proposta.azione, 'rimuovi_giornate');
});

test('persone disattivate: giornate non importate, senza falsi "totale diverso"', () => {
  const pers = [
    { id: 'a', nome: 'Ale', alias: ['ale'] },
    { id: 'f', nome: 'Franci', alias: ['fra', 'francy'], attiva: false },
  ];
  const a = analizzaConteggio(
    ['DESCRIZIONE:', '01/07/2026 Ale/fra 1g', '02/07/2026 Ale Francy 1/2g 1g', 'TOTALE Ale 2g Fra 1 ½ g'],
    { nomeFile: 'Conteggi_Luglio_2026.docx', persone: pers },
  );
  assert.deepEqual(a.giornate.map((g) => g.persona_nome), ['Ale', 'Ale']);
  const escl = a.anomalie.filter((x) => x.tipo === 'persona_esclusa');
  assert.equal(escl.length, 1);
  assert.match(escl[0].messaggio, /Franci: 1 ½/);
  assert.ok(!a.anomalie.some((x) => x.tipo === 'totale_diverso'));
});
