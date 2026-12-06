// Pagina "Soci": dare e avere sul lavoro fatto e registro dei pagamenti in euro tra soci.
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
  const testo = `${formattaData(p.data)} · ${nomi.get(p.da_persona_id)} → ${nomi.get(p.a_persona_id)}, ${euro(importoPagamento(p))}. L'operazione non si può annullare.`;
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
  const valore = valoreGiornata(app);
  const nSoci = ordine.length;
  const aiuto = valore && nSoci >= 2
    ? `Una giornata vale ${euro(valore)}: ${euro(valore / nSoci)} per ciascuno dei ${nSoci} soci, mezza giornata la metà.`
    : 'Scrivi la cifra pagata in euro.';
  const form = h('form', { class: 'form-griglia', onsubmit: (e) => e.preventDefault() },
    campo('Data', h('input', { type: 'date', name: 'data', required: true, value: pg?.data || oggi() })),
    campo('Chi paga', selectSocio('da', soci, daDefault)),
    campo('A chi', selectSocio('a', soci, aDefault)),
    campo('Importo (€)', h('input', { type: 'number', name: 'importo', min: '0.01', step: '0.01', required: true, value: pg?.importo ?? '' }), aiuto),
    campo('Note', h('input', { type: 'text', name: 'note', value: pg?.note || '', placeholder: 'es. bonifico, contanti…' })),
  );

  await modale(pg?.id ? 'Modifica pagamento' : 'Registra un pagamento tra soci', form, [
    pg?.id && {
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
          importo: Math.round(Number(f.get('importo')) * 100) / 100, note: f.get('note') || null,
        };
        if (dati.da_persona_id === dati.a_persona_id) { toast('Chi paga e chi riceve devono essere persone diverse', 'errore'); return; }
        if (!(dati.importo > 0)) { toast('L\'importo deve essere maggiore di zero', 'errore'); return; }
        const ok = await conAttesa(null, async () => { await app.store.salvaPagamento(pg?.id ? { id: pg.id, ...dati } : dati); return true; });
        if (ok) { chiudi(true); await app.ricarica(); toast('Pagamento salvato'); }
      },
    },
  ]);
}

/** Dare e avere tra soci a una certa data: ogni giornata vale V € divisi in quote uguali, al netto dei pagamenti fatti. */
function schedaDareAvere(app, stato) {
  const alla = stato.alla || oggi();
  const r = calcolaSoci(app.dati, { a: alla });
  const c = r.conguaglio;
  const input = h('input', { type: 'date', value: alla, max: '9999-12-31', 'aria-label': 'Calcola alla data', onchange: (e) => { stato.alla = e.target.value || oggi(); app.ridisegna(); } });
  const testa = h('div', { class: 'scheda-testa' }, h('h3', 'Dare e avere tra soci'), h('label', { class: 'campo-inline' }, 'alla data ', input));
  if (c.conti.length < 2) return null;
  if (!c.valore) {
    return h('div', { class: 'scheda' }, testa, h('div', { class: 'avviso avviso-giallo' }, 'Imposta qui sotto il valore di una giornata tra soci per calcolare crediti e debiti.'));
  }
  const n = c.numeroSoci;
  const q = euro(c.quotaEuro);
  const residuo = (v) => (v > 0.004 ? h('span', { class: 'testo-credito' }, `deve ricevere ${euro(v)}`)
    : v < -0.004 ? h('span', { class: 'testo-debito' }, `deve pagare ${euro(-v)}`) : h('span', { class: 'muto' }, 'in pari'));
  return h('div', { class: 'scheda' },
    testa,
    h('p', { class: 'muto' },
      'Una giornata vale ', h('strong', euro(c.valore)), `, cioè ${n} quote da `, h('strong', q), ` (una per socio). Chi lavora mette già la sua quota, quindi riceve ${q} da ciascuno degli altri: `,
      h('strong', `${euro(c.quotaEuro * (n - 1))} netti a giornata`), ` (mezza giornata la metà). Giornate dei soci fino al ${formattaData(alla)}: ${formattaGiorni(c.totGiornate)}. I pagamenti già registrati vengono scalati.`),
    h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
      h('thead', h('tr', h('th', 'Socio'), h('th', { class: 'num' }, 'Situazione'), h('th', { class: 'num' }, 'Lavorate'),
        h('th', { class: 'num', title: `Sue giornate × ${q} × ${n - 1} altri soci` }, 'Da ricevere'),
        h('th', { class: 'num', title: `Giornate degli altri × ${q}` }, 'Da dare'),
        h('th', { class: 'num' }, 'Spettanza'), h('th', { class: 'num' }, 'Già ricevuti'), h('th', { class: 'num' }, 'Già pagati'))),
      h('tbody', c.conti.map((x) => h('tr',
        h('td', h('strong', x.nome)),
        h('td', { class: 'num' }, residuo(x.residuo)),
        h('td', { class: 'num' }, formattaGiorni(x.lavorate)),
        h('td', { class: 'num' }, euro(x.daRicevere)),
        h('td', { class: 'num' }, euro(x.daDare)),
        h('td', { class: 'num forte' }, segno(x.spettanza)),
        h('td', { class: 'num' }, x.ricevuteEuro ? euro(x.ricevuteEuro) : '–'),
        h('td', { class: 'num' }, x.pagateEuro ? euro(x.pagateEuro) : '–')))))),
    h('div', { class: 'pila-piccola' }, h('h4', 'Coppia per coppia (prima dei pagamenti)'),
      h('ul', { class: 'lista-semplice' }, c.perCoppia.map((p) => h('li',
        h('strong', `${p.a} ↔ ${p.b}`), `: ${p.a} deve a ${p.b} ${euro(p.aDeveAb)} (${q} × ${formattaGiorni(p.giornateB)} di ${p.b}), ${p.b} deve a ${p.a} ${euro(p.bDeveAa)} (${q} × ${formattaGiorni(p.giornateA)} di ${p.a}). `,
        p.paga ? h('span', 'Netto: ', h('strong', `${p.paga} → ${p.riceve} ${euro(p.euro)}`)) : h('span', { class: 'muto' }, 'Sono pari.'))))),
    c.saldare.length
      ? h('div', { class: 'pila-piccola' }, h('h4', 'Per chiudere i conti (compensando tutto)'),
        h('ul', { class: 'lista-saldare' }, c.saldare.map((s) => h('li',
          h('span', h('strong', s.da), ' paga ad ', h('strong', s.a), ` ${euro(s.euro)}`),
          app.puoScrivere && h('button', {
            class: 'btn btn-piccolo',
            onclick: () => modificaPagamento(app, { da_persona_id: s.da_id, a_persona_id: s.a_id, importo: s.euro, data: oggi() }),
          }, 'Registra pagamento')))),
        h('small', { class: 'muto' }, 'Il "coppia per coppia" si compensa: i debiti tra i soci in debito si annullano e restano solo i pagamenti verso chi è in credito. "Registra pagamento" propone la cifra esatta, che puoi cambiare se paghi a rate.'))
      : h('p', { class: 'testo-credito' }, 'Tutti i soci sono in pari.'),
  );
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
    h('small', { class: 'muto' }, 'Mezza giornata = metà. Serve per il calcolo del dare e avere; i pagamenti si registrano in euro.'));
}

const statoVista = { alla: null };

export function vistaSoci(app) {
  const r = calcolaSoci(app.dati);
  const soci = r.soci.filter((s) => s.socio || s.pagateEuro || s.ricevuteEuro);
  const scrivere = app.puoScrivere;
  const nomi = new Map(app.dati.persone.map((p) => [p.id, p.nome]));

  return h('section', { class: 'pila' },
    h('div', { class: 'riga-titolo' }, h('h2', 'Soci · dare e avere'),
      h('div', { class: 'riga-controlli' },
        h('button', { class: 'btn btn-piccolo', onclick: (e) => esportaExcel(app, e.currentTarget) }, '⬇ Excel'),
        scrivere && soci.length >= 2 && h('button', { class: 'btn btn-primario btn-piccolo', onclick: () => modificaPagamento(app) }, '+ Registra pagamento'))),
    h('p', { class: 'muto' }, 'Ogni giornata di un socio si divide in quote uguali tra i soci: "Dare e avere" mostra chi è in credito e chi in debito, al netto dei pagamenti in euro registrati qui sotto.'),
    schedaValore(app),
    schedaDareAvere(app, statoVista),
    soci.length < 2 && h('div', { class: 'avviso avviso-giallo' }, 'Servono almeno due soci: segnali in "Persone" con l\'opzione "Socio".'),

    soci.length > 0 && h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Pagamenti fatti e ricevuti (totale)')),
      h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Socio'), h('th', { class: 'num' }, 'Giornate lavorate'), h('th', { class: 'num' }, 'Pagati ad altri'), h('th', { class: 'num' }, 'Ricevuti'), h('th', { class: 'num' }, 'Ricevuti − pagati'))),
        h('tbody', soci.map((s) => h('tr',
          h('td', s.nome),
          h('td', { class: 'num' }, formattaGiorni(s.lavorate)),
          h('td', { class: 'num' }, s.pagateEuro ? euro(s.pagateEuro) : '–'),
          h('td', { class: 'num' }, s.ricevuteEuro ? euro(s.ricevuteEuro) : '–'),
          h('td', { class: 'num forte' }, s.saldo ? segno(s.saldo) : '–'))))))),

    r.coppie.length > 0 && h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Chi ha pagato chi')),
      h('ul', { class: 'lista-semplice' }, r.coppie.map((c) => h('li',
        h('strong', c.da), ' → ', h('strong', c.a), `: ${euro(c.euro)}`,
        h('span', { class: 'muto' }, ` (${c.pagamenti} ${c.pagamenti === 1 ? 'pagamento' : 'pagamenti'})`))))),

    h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Registro pagamenti'), r.totaleEuro > 0 && h('span', { class: 'muto' }, `Totale ${euro(r.totaleEuro)}`)),
      !r.pagamenti.length
        ? h('p', { class: 'muto' }, 'Nessun pagamento registrato.')
        : h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
          h('thead', h('tr', scrivere && h('th', ''), h('th', 'Data'), h('th', 'Chi paga'), h('th', 'A chi'), h('th', { class: 'num' }, 'Importo'), h('th', 'Note'))),
          h('tbody', r.pagamenti.map((p) => h('tr',
            scrivere && h('td', { class: 'azioni-riga' },
              h('button', { class: 'btn-icona', title: 'Modifica', 'aria-label': 'Modifica pagamento', onclick: () => modificaPagamento(app, p) }, '✎'),
              h('button', { class: 'btn-icona', title: 'Elimina', 'aria-label': 'Elimina pagamento', onclick: (e) => eliminaPagamento(app, p, e.currentTarget) }, '🗑')),
            h('td', formattaData(p.data)),
            h('td', nomi.get(p.da_persona_id) || '?'),
            h('td', nomi.get(p.a_persona_id) || '?'),
            h('td', { class: 'num forte' }, euro(importoPagamento(p))),
            h('td', { class: 'muto' }, p.note || '')))))),
    ),
  );
}
