import { h, svuota, toast, conferma, conAttesa, badge } from './dom.js';
import { vistaAnomalia } from './anomalia.js';
import { estraiRigheDocx } from '../lib/docx.js';
import {
  analizzaConteggio, anomalieDuplicatiEsterni, etichettaMese, formattaGiorni, formattaData, ELENCO_CATEGORIE,
} from '../lib/parser.js';
import { euro } from '../lib/calcoli.js';

// Le anteprime restano in memoria anche cambiando pagina.
const anteprime = [];
let prossimoId = 1;

function analizza(app, ap) {
  const analisi = analizzaConteggio(ap.righe, { nomeFile: ap.file.name, persone: app.dati.persone, mese: ap.meseForzato });
  const altri = app.dati.giornate.filter((g) => g.mese !== analisi.mese);
  analisi.anomalie.push(...anomalieDuplicatiEsterni(analisi, altri, etichettaMese));
  ap.analisi = analisi;
  ap.decisioni = new Map(); // key anomalia -> { approva, proposta }
}

async function aggiungiFile(app, files, ridisegna) {
  for (const file of files) {
    if (!/\.docx$/i.test(file.name)) {
      toast(`${file.name}: sono supportati solo file Word .docx`, 'errore');
      continue;
    }
    try {
      const righe = await estraiRigheDocx(await file.arrayBuffer());
      const ap = { id: prossimoId++, file, righe, meseForzato: null };
      analizza(app, ap);
      if (!ap.analisi.giornate.length && !ap.analisi.spese.length) {
        toast(`${file.name}: non ho trovato né giornate né spese. Controlla che sia un file di conteggi.`, 'errore');
      }
      anteprime.push(ap);
    } catch (e) {
      console.error(e);
      toast(`${file.name}: ${e.message}`, 'errore');
    }
  }
  anteprime.sort((a, b) => a.analisi.mese.localeCompare(b.analisi.mese));
  ridisegna();
}

async function salva(app, ap, bottone, ridisegna) {
  const a = ap.analisi;
  const esistente = app.dati.importazioni.find((i) => i.mese === a.mese);
  if (esistente) {
    const ok = await conferma('Sostituire il mese?',
      `Il conteggio di ${etichettaMese(a.mese)} è già stato importato (${esistente.nome_file || 'file'}). Sostituendolo verranno cancellate le giornate, le spese e le segnalazioni importate da quel file (le voci aggiunte a mano restano).`,
      'Sostituisci', true);
    if (!ok) return;
  }
  await conAttesa(bottone, async () => {
    let filePath = null;
    try {
      filePath = await app.store.caricaFile(a.mese, ap.file);
    } catch (e) {
      toast(`Il file originale non è stato archiviato (${e.message}); i dati vengono comunque salvati.`, 'errore');
    }
    const categorie = ap.categorie || {};
    const payload = {
      mese: a.mese,
      nome_file: ap.file.name,
      file_path: filePath,
      testo_originale: a.testo.join('\n'),
      totali_scritti: a.totali_scritti,
      giornate: a.giornate.map(({ key, data, persona_id, nome_originale, quantita, riga_originale, note }) => ({ key, data, persona_id, nome_originale, quantita, riga_originale, note })),
      spese: a.spese.map((s) => ({ descrizione: s.descrizione, importo: s.importo, categoria: categorie[s.key] || s.categoria, riga_originale: s.riga_originale })),
      anomalie: a.anomalie.map(({ key, tipo, gravita, messaggio, riga_originale, proposta }) => ({ key, tipo, gravita, messaggio, riga_originale, proposta })),
    };
    const ris = await app.store.importa(payload, !!esistente);

    let approvate = 0;
    const errori = [];
    if (app.isAdmin) {
      for (const an of a.anomalie) {
        const d = ap.decisioni.get(an.key);
        if (!d?.approva) continue;
        const id = ris.anomalie?.[an.key];
        if (!id) continue;
        try {
          await app.store.approva(id, an.tipo === 'persona_sconosciuta' ? d.proposta : null);
          approvate++;
        } catch (e) {
          if (!/già gestita/i.test(e.message)) errori.push(e.message);
        }
      }
    }
    anteprime.splice(anteprime.indexOf(ap), 1);
    await app.ricarica();
    const nSpese = a.spese.length;
    toast(`${etichettaMese(a.mese)} salvato: ${formattaGiorni(a.giornate.reduce((t, g) => t + g.quantita, 0))} di lavoro, ${nSpese} ${nSpese === 1 ? 'spesa' : 'spese'}${approvate ? `, ${approvate} ${approvate === 1 ? 'correzione approvata' : 'correzioni approvate'}` : ''}.`);
    if (errori.length) toast(`Alcune correzioni non sono state applicate: ${errori.join('; ')}`, 'errore');
    ridisegna();
  });
}

function tabellaTotali(a) {
  const chiavi = new Set([...Object.keys(a.totali_calcolati), ...Object.keys(a.totali_scritti)]);
  return h('table', { class: 'tabella tabella-compatta' },
    h('thead', h('tr', h('th', 'Persona'), h('th', { class: 'num' }, 'Somma righe'), h('th', { class: 'num' }, 'Totale scritto'), h('th', ''))),
    h('tbody', [...chiavi].map((k) => {
      const c = a.totali_calcolati[k];
      const s = a.totali_scritti[k];
      const nonAssociato = !(c?.persona_id || s?.persona_id);
      const uguale = c && s && Math.abs(c.quantita - s.quantita) < 1e-9;
      return h('tr',
        h('td', (c || s).nome, nonAssociato && h('span', { class: 'testo-avviso' }, ' (sconosciuto)')),
        h('td', { class: 'num' }, c ? formattaGiorni(c.quantita) : '–'),
        h('td', { class: 'num' }, s ? formattaGiorni(s.quantita) : '–'),
        h('td', !Object.keys(a.totali_scritti).length ? '' : uguale ? badge('✓ coincide', 'ok') : badge('≠ diverso', 'avviso')));
    })));
}

function vistaAnteprima(app, ap, ridisegna) {
  const a = ap.analisi;
  const esistente = app.dati.importazioni.find((i) => i.mese === a.mese);
  const totSpese = a.spese.reduce((s, x) => s + x.importo, 0);
  const totGiorni = a.giornate.reduce((s, x) => s + x.quantita, 0);
  const daVerificare = a.anomalie.filter((x) => x.gravita !== 'info').length;

  const inputMese = h('input', {
    type: 'month', value: a.mese.slice(0, 7), 'aria-label': 'Mese del conteggio',
    onchange: (e) => {
      if (!e.target.value) return;
      ap.meseForzato = `${e.target.value}-01`;
      analizza(app, ap);
      ridisegna();
    },
  });

  const conProposta = a.anomalie.filter((x) => x.proposta?.azione && x.proposta.azione !== 'nessuna');
  const approvaTutte = app.isAdmin && conProposta.length > 0 && h('button', {
    class: 'btn btn-piccolo',
    onclick: () => {
      const tutte = conProposta.every((x) => ap.decisioni.get(x.key)?.approva);
      for (const x of conProposta) {
        const d = ap.decisioni.get(x.key) || {};
        ap.decisioni.set(x.key, { ...d, approva: !tutte });
      }
      ridisegna();
    },
  }, conProposta.every((x) => ap.decisioni.get(x.key)?.approva) ? 'Deseleziona tutte' : `Seleziona tutte le correzioni (${conProposta.length})`);

  return h('article', { class: 'scheda anteprima' },
    h('div', { class: 'scheda-testa' },
      h('div',
        h('h3', `📄 ${ap.file.name}`),
        h('div', { class: 'riga-controlli' },
          h('label', { class: 'campo-inline' }, 'Mese del conteggio: ', inputMese),
          h('small', { class: 'muto' }, ap.meseForzato ? '(scelto a mano)' : `(ricavato da: ${a.fonte_mese})`))),
      h('button', { class: 'btn-icona', 'aria-label': 'Scarta questo file', title: 'Scarta', onclick: () => { anteprime.splice(anteprime.indexOf(ap), 1); ridisegna(); } }, '×')),
    esistente && h('div', { class: 'avviso avviso-giallo' }, `Attenzione: ${etichettaMese(a.mese)} è già stato importato (${esistente.nome_file || ''}). Salvando, il conteggio precedente verrà sostituito.`),
    h('div', { class: 'kpi-griglia kpi-piccoli' },
      h('div', { class: 'kpi' }, h('div', { class: 'kpi-titolo' }, 'Giornate'), h('div', { class: 'kpi-valore' }, formattaGiorni(totGiorni)), h('div', { class: 'kpi-nota' }, `${a.giornate.length} righe persona/giorno`)),
      h('div', { class: 'kpi' }, h('div', { class: 'kpi-titolo' }, 'Spese'), h('div', { class: 'kpi-valore' }, euro(totSpese)), h('div', { class: 'kpi-nota' }, `${a.spese.length} ${a.spese.length === 1 ? 'voce' : 'voci'}`)),
      h('div', { class: 'kpi' }, h('div', { class: 'kpi-titolo' }, 'Segnalazioni'), h('div', { class: 'kpi-valore' }, String(daVerificare)), h('div', { class: 'kpi-nota' }, `${a.anomalie.length - daVerificare} informative`))),

    h('h4', 'Totali per persona'),
    tabellaTotali(a),

    a.anomalie.length > 0 && h('div', { class: 'pila-piccola' },
      h('div', { class: 'riga-titolo' }, h('h4', 'Segnalazioni'), approvaTutte),
      !app.isAdmin && h('p', { class: 'muto' }, 'Le correzioni potranno essere approvate da un amministratore dopo il salvataggio. I dati vengono salvati così come sono scritti nel file.'),
      a.anomalie.map((x) => vistaAnomalia(x, {
        persone: app.dati.persone, isAdmin: app.isAdmin,
        anteprima: {
          approva: !!ap.decisioni.get(x.key)?.approva,
          onToggle: (v) => { ap.decisioni.set(x.key, { ...(ap.decisioni.get(x.key) || {}), approva: v }); ridisegna(); },
          onProposta: (p) => { ap.decisioni.set(x.key, { ...(ap.decisioni.get(x.key) || {}), proposta: p }); },
        },
      }))),

    h('details', { class: 'dettagli' },
      h('summary', `Giornate lette (${a.giornate.length})`),
      h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella tabella-compatta' },
        h('thead', h('tr', h('th', 'Data'), h('th', 'Persona'), h('th', { class: 'num' }, 'Giornate'), h('th', 'Note'))),
        h('tbody', a.giornate.map((g) => h('tr',
          h('td', formattaData(g.data)),
          h('td', g.persona_nome || h('span', { class: 'testo-avviso' }, `${g.nome_originale} (?)`)),
          h('td', { class: 'num' }, formattaGiorni(g.quantita)),
          h('td', { class: 'muto' }, g.note || '')))))),
    ),
    h('details', { class: 'dettagli', open: true },
      h('summary', `Spese lette (${a.spese.length}) — puoi cambiare la categoria`),
      h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella tabella-compatta' },
        h('thead', h('tr', h('th', 'Descrizione'), h('th', 'Categoria'), h('th', { class: 'num' }, 'Importo'))),
        h('tbody', a.spese.map((s) => h('tr',
          h('td', s.descrizione),
          h('td', h('select', {
            'aria-label': `Categoria di ${s.descrizione}`,
            onchange: (e) => { ap.categorie = { ...(ap.categorie || {}), [s.key]: e.target.value }; },
          }, ELENCO_CATEGORIE.map((c) => h('option', { value: c, selected: (ap.categorie?.[s.key] || s.categoria) === c }, c)))),
          h('td', { class: 'num' }, euro(s.importo))))),
        h('tfoot', h('tr', h('th', 'Totale'), h('th', ''), h('th', { class: 'num' }, euro(totSpese))))))),
    h('details', { class: 'dettagli' },
      h('summary', 'Testo originale del file'),
      h('pre', { class: 'testo-file' }, a.testo.filter((t) => t.trim()).join('\n'))),

    h('div', { class: 'azioni-fondo' },
      h('button', { class: 'btn', onclick: () => { anteprime.splice(anteprime.indexOf(ap), 1); ridisegna(); } }, 'Scarta'),
      h('button', { class: 'btn btn-primario', onclick: (e) => salva(app, ap, e.currentTarget, ridisegna) }, esistente ? 'Sostituisci nel database' : 'Salva nel database')),
  );
}

export function vistaImporta(app) {
  const contenitore = h('section', { class: 'pila' });
  const ridisegna = () => svuota(contenitore, corpo());
  const input = h('input', { type: 'file', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', multiple: true, hidden: true, onchange: (e) => { aggiungiFile(app, [...e.target.files], ridisegna); e.target.value = ''; } });

  const corpo = () => [
    !app.puoScrivere
      ? h('div', { class: 'avviso avviso-blu' }, 'Il tuo account è in sola lettura: chiedi a un amministratore il ruolo "editor" per importare i file.')
      : h('div', {
        class: 'zona-drop', tabindex: '0', role: 'button', 'aria-label': 'Scegli i file dei conteggi da importare',
        onclick: () => input.click(),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } },
        ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('sopra'); },
        ondragleave: (e) => e.currentTarget.classList.remove('sopra'),
        ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('sopra'); aggiungiFile(app, [...e.dataTransfer.files], ridisegna); },
      },
      h('div', { class: 'zona-drop-icona' }, '⬆'),
      h('strong', 'Trascina qui i file dei conteggi mensili (.docx)'),
      h('span', 'oppure clicca per sceglierli — puoi caricarne più di uno insieme'),
      h('small', { class: 'muto' }, 'Il file viene letto e mostrato in anteprima: niente viene salvato finché non premi "Salva nel database".'),
      input),
    anteprime.map((ap) => vistaAnteprima(app, ap, ridisegna)),
    app.dati.importazioni.length > 0 && h('div', { class: 'scheda' },
      h('h3', 'Mesi già importati'),
      h('ul', { class: 'lista-semplice' }, [...app.dati.importazioni].sort((x, y) => x.mese.localeCompare(y.mese)).map((i) => h('li',
        h('a', { href: `#/mesi/${i.mese.slice(0, 7)}` }, etichettaMese(i.mese)),
        h('span', { class: 'muto' }, ` — ${i.nome_file || ''}, caricato ${new Date(i.created_at).toLocaleDateString('it-IT')}${i.caricato_da ? ` da ${i.caricato_da}` : ''}`))))),
  ];
  svuota(contenitore, corpo());
  return contenitore;
}
