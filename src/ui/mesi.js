import { h, modale, conferma, conAttesa, campo, toast, badge } from './dom.js';
import { vistaAnomalia } from './anomalia.js';
import { etichettaMese, formattaData, formattaGiorni, ELENCO_CATEGORIE, CATEGORIA_ALTRO, categoriaSpesa } from '../lib/parser.js';
import { euro, nomePersona, costoGiornata, chiaveGiornata } from '../lib/calcoli.js';

const meseOggi = () => new Date().toISOString().slice(0, 7);

export function vistaElencoMesi(app) {
  const r = app.riepilogo;
  const apri = h('input', { type: 'month', value: meseOggi(), 'aria-label': 'Mese da aprire' });
  return h('section', { class: 'pila' },
    h('div', { class: 'riga-titolo' },
      h('h2', 'Mesi'),
      app.puoScrivere && h('div', { class: 'riga-controlli' }, apri,
        h('button', { class: 'btn btn-piccolo', onclick: () => apri.value && app.naviga('mesi', apri.value) }, 'Apri / aggiungi voci a mano'))),
    !r.mesi.length && h('p', { class: 'muto' }, 'Nessun mese ancora: importa i file dei conteggi.'),
    h('div', { class: 'griglia-mesi' }, r.mesi.map((m) => h('a', { class: 'scheda scheda-mese', href: `#/mesi/${m.mese.slice(0, 7)}` },
      h('div', { class: 'riga-titolo' }, h('h3', etichettaMese(m.mese)), m.anomalieAperte ? badge(`⚠ ${m.anomalieAperte}`, 'avviso') : badge('✓', 'ok')),
      h('div', { class: 'mese-totale' }, euro(m.totale)),
      h('div', { class: 'mese-dettaglio' },
        h('span', `${formattaGiorni(m.giornate)} · ${euro(m.manodopera)}`),
        h('span', `Spese ${euro(m.spese)}`)),
      !m.importato && h('small', { class: 'muto' }, 'solo voci inserite a mano'))),
    ),
  );
}

function selectPersona(persone, valore) {
  return h('select', { name: 'persona_id', required: true },
    h('option', { value: '' }, '— scegli —'),
    persone.filter((p) => p.attiva !== false || p.id === valore).map((p) => h('option', { value: p.id, selected: p.id === valore }, p.nome)));
}

async function modificaGiornata(app, mese, g = null) {
  const form = h('form', { class: 'form-griglia', onsubmit: (e) => e.preventDefault() },
    campo('Data', h('input', { type: 'date', name: 'data', required: true, value: g?.data || `${mese.slice(0, 7)}-01` })),
    campo('Persona', selectPersona(app.dati.persone, g?.persona_id)),
    campo('Giornate', h('input', { type: 'number', name: 'quantita', min: '0.25', step: '0.25', required: true, value: g?.quantita ?? 1 }), '1 = giornata intera, 0,5 = mezza'),
    campo('Note', h('input', { type: 'text', name: 'note', value: g?.note || '' })),
    g?.riga_originale && h('p', { class: 'muto piena' }, 'Riga originale: ', h('code', g.riga_originale.replace(/\s{3,}/g, '   '))),
  );
  await modale(g ? 'Modifica giornata' : 'Aggiungi giornata', form, [
    { testo: 'Annulla', valore: false },
    {
      testo: 'Salva', classe: 'btn-primario',
      onclick: async (chiudi) => {
        if (!form.reportValidity()) return;
        const f = new FormData(form);
        const dati = { data: f.get('data'), persona_id: f.get('persona_id'), quantita: Number(f.get('quantita')), note: f.get('note') || null };
        const ok = await conAttesa(null, async () => {
          await app.store.salvaGiornata(g ? { id: g.id, ...dati } : { ...dati, mese, nome_originale: app.dati.persone.find((p) => p.id === dati.persona_id)?.nome });
          return true;
        });
        if (ok) { chiudi(true); await app.ricarica(); toast('Giornata salvata'); }
      },
    },
  ]);
}

async function modificaSpesa(app, mese, s = null) {
  const descr = h('input', { type: 'text', name: 'descrizione', required: true, value: s?.descrizione || '' });
  const cat = h('select', { name: 'categoria' }, ELENCO_CATEGORIE.map((c) => h('option', { value: c, selected: (s?.categoria || CATEGORIA_ALTRO) === c }, c)));
  if (!s) descr.addEventListener('change', () => { cat.value = categoriaSpesa(descr.value); });
  const form = h('form', { class: 'form-griglia', onsubmit: (e) => e.preventDefault() },
    campo('Descrizione', descr),
    campo('Importo (€)', h('input', { type: 'number', name: 'importo', step: '0.01', required: true, value: s?.importo ?? '' })),
    campo('Categoria', cat),
    campo('Data (facoltativa)', h('input', { type: 'date', name: 'data', value: s?.data || '' })),
    campo('Note', h('input', { type: 'text', name: 'note', value: s?.note || '' })),
  );
  await modale(s ? 'Modifica spesa' : 'Aggiungi spesa', form, [
    { testo: 'Annulla', valore: false },
    {
      testo: 'Salva', classe: 'btn-primario',
      onclick: async (chiudi) => {
        if (!form.reportValidity()) return;
        const f = new FormData(form);
        const dati = { descrizione: f.get('descrizione').trim(), importo: Number(f.get('importo')), categoria: f.get('categoria'), data: f.get('data') || null, note: f.get('note') || null };
        const ok = await conAttesa(null, async () => { await app.store.salvaSpesa(s ? { id: s.id, ...dati } : { ...dati, mese }); return true; });
        if (ok) { chiudi(true); await app.ricarica(); toast('Spesa salvata'); }
      },
    },
  ]);
}

export function vistaMese(app, meseParam) {
  const mese = `${meseParam}-01`;
  const pb = new Map(app.dati.persone.map((p) => [p.id, p]));
  const imp = app.dati.importazioni.find((i) => i.mese === mese);
  const giornate = app.dati.giornate.filter((g) => g.mese === mese).sort((a, b) => a.data.localeCompare(b.data) || nomePersona(a, pb).localeCompare(nomePersona(b, pb)));
  const spese = app.dati.spese.filter((s) => s.mese === mese);
  const anomalie = imp ? app.dati.anomalie.filter((a) => a.importazione_id === imp.id) : [];
  const m = app.riepilogo.mesi.find((x) => x.mese === mese) || { giornate: 0, manodopera: 0, spese: 0, totale: 0, perPersona: new Map() };
  const aperte = anomalie.filter((a) => a.stato === 'aperta');
  const chiuse = anomalie.filter((a) => a.stato !== 'aperta');
  const scrivi = app.puoScrivere;

  // persone del mese, confrontate con il totale scritto nel file
  const scritti = imp?.totali_scritti || {};
  const perPersona = [...m.perPersona.entries()].map(([k, v]) => {
    const g = giornate.find((x) => chiaveGiornata(x) === k);
    const scritto = Object.values(scritti).find((s) => (s.persona_id && s.persona_id === k));
    return { nome: g ? nomePersona(g, pb) : k, ...v, scritto: scritto?.quantita };
  }).sort((a, b) => b.giornate - a.giornate);

  const elimina = async (bottone) => {
    if (!imp) return;
    if (!(await conferma('Eliminare il conteggio importato?', `Verranno eliminate tutte le giornate, spese e segnalazioni importate dal file "${imp.nome_file}" per ${etichettaMese(mese)}. Le voci aggiunte a mano restano.`, 'Elimina', true))) return;
    await conAttesa(bottone, async () => { await app.store.eliminaImportazione(imp.id); await app.ricarica(); toast('Conteggio eliminato'); app.naviga('mesi'); });
  };

  return h('section', { class: 'pila' },
    h('div', { class: 'riga-titolo' },
      h('div', h('a', { href: '#/mesi', class: 'link-indietro' }, '← Tutti i mesi'), h('h2', etichettaMese(mese))),
      h('div', { class: 'azioni' },
        imp?.file_path && h('button', { class: 'btn btn-piccolo', onclick: (e) => conAttesa(e.currentTarget, async () => { window.open(await app.store.urlFile(imp.file_path), '_blank', 'noopener'); }) }, '⬇ File originale'),
        imp && scrivi && h('button', { class: 'btn btn-piccolo btn-pericolo-testo', onclick: (e) => elimina(e.currentTarget) }, 'Elimina conteggio'))),
    imp ? h('p', { class: 'muto' }, `Importato da "${imp.nome_file}" il ${new Date(imp.created_at).toLocaleString('it-IT')}${imp.caricato_da ? ` da ${imp.caricato_da}` : ''}.`)
      : h('p', { class: 'muto' }, 'Nessun file importato per questo mese: puoi inserire le voci a mano.'),

    h('div', { class: 'kpi-griglia' },
      h('div', { class: 'kpi' }, h('div', { class: 'kpi-titolo' }, 'Totale mese'), h('div', { class: 'kpi-valore' }, euro(m.totale))),
      h('div', { class: 'kpi' }, h('div', { class: 'kpi-titolo' }, 'Manodopera'), h('div', { class: 'kpi-valore' }, euro(m.manodopera)), h('div', { class: 'kpi-nota' }, formattaGiorni(m.giornate))),
      h('div', { class: 'kpi' }, h('div', { class: 'kpi-titolo' }, 'Spese'), h('div', { class: 'kpi-valore' }, euro(m.spese)), h('div', { class: 'kpi-nota' }, `${spese.length} voci`))),

    aperte.length > 0 && h('div', { class: 'scheda' },
      h('h3', `Segnalazioni da verificare (${aperte.length})`),
      !app.isAdmin && h('p', { class: 'muto' }, 'Solo un amministratore può approvare le correzioni.'),
      h('div', { class: 'pila-piccola' }, aperte.map((a) => vistaAnomalia(a, { persone: app.dati.persone, isAdmin: app.isAdmin, ...app.azioniAnomalia(a) })))),

    perPersona.length > 0 && h('div', { class: 'scheda' },
      h('h3', 'Riepilogo persone'),
      h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Persona'), h('th', { class: 'num' }, 'Giornate'), Object.keys(scritti).length > 0 && h('th', { class: 'num' }, 'Scritto nel file'), h('th', { class: 'num' }, 'Costo'))),
        h('tbody', perPersona.map((p) => h('tr',
          h('td', p.nome),
          h('td', { class: 'num forte' }, formattaGiorni(p.giornate)),
          Object.keys(scritti).length > 0 && h('td', { class: 'num' }, p.scritto == null ? '–' : Math.abs(p.scritto - p.giornate) < 1e-9 ? formattaGiorni(p.scritto) : h('span', { class: 'testo-avviso', title: 'Diverso dal totale calcolato' }, `${formattaGiorni(p.scritto)} ≠`)),
          h('td', { class: 'num' }, euro(p.costo)))))))),

    h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', `Giornate (${giornate.length})`),
        scrivi && h('button', { class: 'btn btn-piccolo btn-primario', onclick: () => modificaGiornata(app, mese) }, '+ Aggiungi giornata')),
      giornate.length === 0 ? h('p', { class: 'muto' }, 'Nessuna giornata.') : h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Data'), h('th', 'Persona'), h('th', { class: 'num' }, 'Giornate'), h('th', { class: 'num' }, 'Costo'), h('th', 'Note'), scrivi && h('th', ''))),
        h('tbody', giornate.map((g) => {
          const fuoriMese = g.data.slice(0, 7) !== meseParam;
          return h('tr', { title: g.riga_originale ? `Riga originale: ${g.riga_originale.replace(/\s{3,}/g, '   ')}` : 'Inserita a mano' },
            h('td', fuoriMese ? h('span', { class: 'testo-avviso', title: 'Data fuori dal mese del conteggio' }, formattaData(g.data)) : formattaData(g.data)),
            h('td', g.persona_id ? nomePersona(g, pb) : h('span', { class: 'testo-avviso' }, nomePersona(g, pb))),
            h('td', { class: 'num' }, formattaGiorni(g.quantita)),
            h('td', { class: 'num' }, euro(costoGiornata(g, pb))),
            h('td', { class: 'muto' }, [g.note, !g.importazione_id && 'a mano'].filter(Boolean).join(' · ')),
            scrivi && h('td', { class: 'azioni-riga' },
              h('button', { class: 'btn-icona', title: 'Modifica', 'aria-label': 'Modifica giornata', onclick: () => modificaGiornata(app, mese, g) }, '✎'),
              h('button', {
                class: 'btn-icona', title: 'Elimina', 'aria-label': 'Elimina giornata',
                onclick: async (e) => {
                  if (!(await conferma('Eliminare la giornata?', `${nomePersona(g, pb)} — ${formattaData(g.data)} (${formattaGiorni(g.quantita)})`, 'Elimina', true))) return;
                  await conAttesa(e.currentTarget, async () => { await app.store.eliminaGiornata(g.id); await app.ricarica(); });
                },
              }, '🗑')));
        })))),
    ),

    h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', `Spese (${spese.length})`),
        scrivi && h('button', { class: 'btn btn-piccolo btn-primario', onclick: () => modificaSpesa(app, mese) }, '+ Aggiungi spesa')),
      spese.length === 0 ? h('p', { class: 'muto' }, 'Nessuna spesa.') : h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Descrizione'), h('th', 'Categoria'), h('th', { class: 'num' }, 'Importo'), h('th', 'Note'), scrivi && h('th', ''))),
        h('tbody', spese.map((s) => h('tr',
          h('td', s.descrizione, s.data && h('small', { class: 'muto' }, ` (${formattaData(s.data)})`)),
          h('td', s.categoria || CATEGORIA_ALTRO),
          h('td', { class: 'num' }, euro(s.importo)),
          h('td', { class: 'muto' }, [s.note, !s.importazione_id && 'a mano'].filter(Boolean).join(' · ')),
          scrivi && h('td', { class: 'azioni-riga' },
            h('button', { class: 'btn-icona', title: 'Modifica', 'aria-label': 'Modifica spesa', onclick: () => modificaSpesa(app, mese, s) }, '✎'),
            h('button', {
              class: 'btn-icona', title: 'Elimina', 'aria-label': 'Elimina spesa',
              onclick: async (e) => {
                if (!(await conferma('Eliminare la spesa?', `${s.descrizione} — ${euro(s.importo)}`, 'Elimina', true))) return;
                await conAttesa(e.currentTarget, async () => { await app.store.eliminaSpesa(s.id); await app.ricarica(); });
              },
            }, '🗑'))))),
        h('tfoot', h('tr', h('th', 'Totale'), h('th', ''), h('th', { class: 'num' }, euro(m.spese)), h('th', ''), scrivi && h('th', '')))))),

    chiuse.length > 0 && h('details', { class: 'scheda dettagli' },
      h('summary', `Segnalazioni già gestite (${chiuse.length})`),
      h('div', { class: 'pila-piccola' }, chiuse.map((a) => vistaAnomalia(a, { persone: app.dati.persone, isAdmin: app.isAdmin, ...app.azioniAnomalia(a) })))),

    imp?.testo_originale && h('details', { class: 'scheda dettagli' },
      h('summary', 'Testo originale del file'),
      h('pre', { class: 'testo-file' }, imp.testo_originale.split('\n').filter((t) => t.trim()).join('\n'))),
  );
}
