// Pagina "Soci": registro delle giornate pagate da un socio a un altro e saldo per socio.
import { h, modale, conferma, conAttesa, campo, toast } from './dom.js';
import { formattaData, formattaGiorni } from '../lib/parser.js';
import { euro } from '../lib/calcoli.js';
import { calcolaSoci, importoPagamento } from '../lib/soci.js';
import { esportaExcel } from './riepilogo.js';

const oggi = () => new Date().toISOString().slice(0, 10);
const valoreGiornata = (app) => Number(app.dati.impostazioni?.valore_giornata_soci) || 0;
const segno = (n) => (n > 0 ? `+${euro(n)}` : euro(n));

function selectSocio(nome, soci, valore) {
  return h('select', { name: nome, required: true },
    h('option', { value: '' }, '— scegli —'),
    soci.map((p) => h('option', { value: p.id, selected: p.id === valore }, p.nome)));
}

/** Chiede conferma ed elimina un pagamento. Ritorna true se eliminato. */
async function eliminaPagamento(app, p, bottone) {
  const nomi = new Map(app.dati.persone.map((x) => [x.id, x.nome]));
  const testo = `${formattaData(p.data)} · ${nomi.get(p.da_persona_id)} → ${nomi.get(p.a_persona_id)}, ${formattaGiorni(Number(p.giornate))} (${euro(importoPagamento(p))}). L'operazione non si può annullare.`;
  if (!(await conferma('Eliminare il pagamento?', testo, 'Elimina', true))) return false;
  const ok = await conAttesa(bottone, async () => { await app.store.eliminaPagamento(p.id); return true; });
  if (ok) { await app.ricarica(); toast('Pagamento eliminato'); }
  return !!ok;
}

async function modificaPagamento(app, pg = null) {
  const soci = app.dati.persone.filter((p) => p.socio || p.id === pg?.da_persona_id || p.id === pg?.a_persona_id);
  // proposta: chi paga è il socio con meno giornate, chi riceve quello con più giornate
  const ordine = calcolaSoci(app.dati).soci.filter((s) => s.socio);
  const daDefault = pg?.da_persona_id || ordine[ordine.length - 1]?.id;
  const aDefault = pg?.a_persona_id || ordine[0]?.id;
  const importo = h('strong', '');
  const form = h('form', { class: 'form-griglia', onsubmit: (e) => e.preventDefault() },
    campo('Data', h('input', { type: 'date', name: 'data', required: true, value: pg?.data || oggi() })),
    campo('Chi paga', selectSocio('da', soci, daDefault)),
    campo('A chi', selectSocio('a', soci, aDefault)),
    campo('Giornate pagate', h('input', { type: 'number', name: 'giornate', min: '0.5', step: '0.5', required: true, value: pg?.giornate ?? 1 }), '1 = giornata intera, 0,5 = mezza'),
    campo('Valore di una giornata (€)', h('input', { type: 'number', name: 'valore', min: '0', step: '0.01', required: true, value: pg?.valore_giornata ?? valoreGiornata(app) }), 'Proposto dal valore impostato in questa pagina; resta salvato su questo pagamento.'),
    campo('Note', h('input', { type: 'text', name: 'note', value: pg?.note || '', placeholder: 'es. bonifico, contanti…' })),
    h('p', { class: 'piena' }, 'Importo: ', importo),
  );
  const aggiorna = () => {
    const f = new FormData(form);
    importo.textContent = euro(importoPagamento({ giornate: f.get('giornate'), valore_giornata: f.get('valore') }));
  };
  form.addEventListener('input', aggiorna);
  aggiorna();

  await modale(pg ? 'Modifica pagamento' : 'Registra un pagamento di giornate', form, [
    pg && {
      testo: '🗑 Elimina', classe: 'btn-pericolo-testo',
      onclick: async (chiudi) => { chiudi(false); await eliminaPagamento(app, pg); },
    },
    { testo: 'Annulla', valore: false },
    {
      testo: 'Salva', classe: 'btn-primario',
      onclick: async (chiudi) => {
        if (!form.reportValidity()) return;
        const f = new FormData(form);
        const dati = {
          data: f.get('data'), da_persona_id: f.get('da'), a_persona_id: f.get('a'),
          giornate: Number(f.get('giornate')), valore_giornata: Number(f.get('valore')), note: f.get('note') || null,
        };
        if (dati.da_persona_id === dati.a_persona_id) { toast('Chi paga e chi riceve devono essere persone diverse', 'errore'); return; }
        const ok = await conAttesa(null, async () => { await app.store.salvaPagamento(pg ? { id: pg.id, ...dati } : dati); return true; });
        if (ok) { chiudi(true); await app.ricarica(); toast('Pagamento salvato'); }
      },
    },
  ]);
}

function schedaValore(app) {
  const valore = valoreGiornata(app);
  if (!app.isAdmin) {
    return h('p', { class: 'muto' }, 'Valore di una giornata tra soci: ', h('strong', valore ? euro(valore) : 'non impostato'), ' (mezza giornata = metà).');
  }
  const input = h('input', { type: 'number', min: '0', step: '0.01', class: 'input-piccolo', value: valore || '', 'aria-label': 'Valore di una giornata in euro' });
  return h('div', { class: 'riga-controlli' },
    h('label', { class: 'campo-inline' }, 'Valore di una giornata tra soci (€): ', input),
    h('button', {
      class: 'btn btn-piccolo',
      onclick: (e) => conAttesa(e.currentTarget, async () => {
        await app.store.salvaImpostazione('valore_giornata_soci', Number(input.value) || 0);
        await app.ricarica();
        toast('Valore della giornata salvato');
      }),
    }, 'Salva'),
    h('small', { class: 'muto' }, 'Mezza giornata = metà. Vale per i nuovi pagamenti; quelli già registrati tengono il loro valore.'));
}

export function vistaSoci(app) {
  const r = calcolaSoci(app.dati);
  const soci = r.soci.filter((s) => s.socio || s.pagateGiornate || s.ricevuteGiornate);
  const scrivere = app.puoScrivere;
  const nomi = new Map(app.dati.persone.map((p) => [p.id, p.nome]));

  return h('section', { class: 'pila' },
    h('div', { class: 'riga-titolo' }, h('h2', 'Soci · giornate pagate'),
      h('div', { class: 'riga-controlli' },
        h('button', { class: 'btn btn-piccolo', onclick: (e) => esportaExcel(app, e.currentTarget) }, '⬇ Excel'),
        scrivere && soci.length >= 2 && h('button', { class: 'btn btn-primario btn-piccolo', onclick: () => modificaPagamento(app) }, '+ Registra pagamento'))),
    h('p', { class: 'muto' }, 'Ogni socio decide liberamente quante giornate pagare a un altro socio (di solito ad Ale). Registra qui ogni pagamento: l\'app tiene il conto di quanto ha dato e ricevuto ciascuno.'),
    schedaValore(app),
    soci.length < 2 && h('div', { class: 'avviso avviso-giallo' }, 'Servono almeno due soci: segnali in "Persone" con l\'opzione "Socio".'),

    soci.length > 0 && h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Situazione per socio')),
      h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Socio'), h('th', { class: 'num' }, 'Giornate lavorate'), h('th', { class: 'num' }, 'Pagate ad altri'), h('th', { class: 'num' }, 'Ricevute'), h('th', { class: 'num' }, 'Saldo'))),
        h('tbody', soci.map((s) => h('tr',
          h('td', s.nome),
          h('td', { class: 'num' }, formattaGiorni(s.lavorate)),
          h('td', { class: 'num' }, s.pagateGiornate ? `${formattaGiorni(s.pagateGiornate)} · ${euro(s.pagateEuro)}` : '–'),
          h('td', { class: 'num' }, s.ricevuteGiornate ? `${formattaGiorni(s.ricevuteGiornate)} · ${euro(s.ricevuteEuro)}` : '–'),
          h('td', { class: 'num forte' }, s.saldo ? segno(s.saldo) : '–'))))))),

    r.coppie.length > 0 && h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Chi ha pagato chi')),
      h('ul', { class: 'lista-semplice' }, r.coppie.map((c) => h('li',
        h('strong', c.da), ' → ', h('strong', c.a), `: ${formattaGiorni(c.giornate)}, ${euro(c.euro)}`,
        h('span', { class: 'muto' }, ` (${c.pagamenti} ${c.pagamenti === 1 ? 'pagamento' : 'pagamenti'})`))))),

    h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Registro pagamenti'), r.totaleEuro > 0 && h('span', { class: 'muto' }, `Totale ${euro(r.totaleEuro)}`)),
      !r.pagamenti.length
        ? h('p', { class: 'muto' }, 'Nessun pagamento registrato.')
        : h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
          h('thead', h('tr', scrivere && h('th', ''), h('th', 'Data'), h('th', 'Chi paga'), h('th', 'A chi'), h('th', { class: 'num' }, 'Giornate'), h('th', { class: 'num' }, '€ / giorno'), h('th', { class: 'num' }, 'Importo'), h('th', 'Note'))),
          h('tbody', r.pagamenti.map((p) => h('tr',
            scrivere && h('td', { class: 'azioni-riga' },
              h('button', { class: 'btn-icona', title: 'Modifica', 'aria-label': 'Modifica pagamento', onclick: () => modificaPagamento(app, p) }, '✎'),
              h('button', { class: 'btn-icona', title: 'Elimina', 'aria-label': 'Elimina pagamento', onclick: (e) => eliminaPagamento(app, p, e.currentTarget) }, '🗑')),
            h('td', formattaData(p.data)),
            h('td', nomi.get(p.da_persona_id) || '?'),
            h('td', nomi.get(p.a_persona_id) || '?'),
            h('td', { class: 'num' }, formattaGiorni(Number(p.giornate))),
            h('td', { class: 'num' }, euro(p.valore_giornata)),
            h('td', { class: 'num forte' }, euro(importoPagamento(p))),
            h('td', { class: 'muto' }, p.note || '')))))),
    ),
  );
}
