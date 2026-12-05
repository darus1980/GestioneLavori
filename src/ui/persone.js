import { h, modale, conferma, conAttesa, campo, toast, badge } from './dom.js';
import { normalizzaNome, formattaGiorni } from '../lib/parser.js';
import { euro } from '../lib/calcoli.js';

async function modificaPersona(app, p = null) {
  const form = h('form', { class: 'form-griglia', onsubmit: (e) => e.preventDefault() },
    campo('Nome', h('input', { type: 'text', name: 'nome', required: true, value: p?.nome || '' })),
    campo('Tariffa giornaliera (€)', h('input', { type: 'number', name: 'tariffa', min: '0', step: '0.01', value: p?.tariffa_giornaliera ?? 0 }), 'Costo di una giornata intera; mezza giornata = metà. 0 se non pagato.'),
    campo('Nomi nei file', h('input', { type: 'text', name: 'alias', value: (p?.alias || []).join(', ') }), 'Separati da virgola, es: fra, franci, francy. Maiuscole e accenti non contano.'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'gruppo', checked: p?.gruppo }), ' È un gruppo / una coppia (es. "Ragazzi")'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'socio', checked: p?.socio }), ' Socio (compare nella pagina "Soci" per i pagamenti di giornate)'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'attiva', checked: p ? p.attiva !== false : true }), ' Attiva (se la disattivi, le sue giornate nei file importati non vengono conteggiate)'),
    campo('Note', h('input', { type: 'text', name: 'note', value: p?.note || '' })),
  );
  await modale(p ? `Modifica ${p.nome}` : 'Nuova persona', form, [
    { testo: 'Annulla', valore: false },
    {
      testo: 'Salva', classe: 'btn-primario',
      onclick: async (chiudi) => {
        if (!form.reportValidity()) return;
        const f = new FormData(form);
        const alias = [...new Set(String(f.get('alias')).split(',').map(normalizzaNome).filter(Boolean))];
        const dati = {
          nome: f.get('nome').trim(), tariffa_giornaliera: Number(f.get('tariffa')) || 0, alias,
          gruppo: f.get('gruppo') === 'on', socio: f.get('socio') === 'on', attiva: f.get('attiva') === 'on', note: f.get('note') || null,
        };
        // un nome alternativo non può appartenere a due persone
        const conflitto = app.dati.persone.find((x) => x.id !== p?.id && alias.some((a) => (x.alias || []).includes(a)));
        if (conflitto) { toast(`Un nome alternativo è già usato da ${conflitto.nome}`, 'errore'); return; }
        const ok = await conAttesa(null, async () => { await app.store.salvaPersona(p ? { id: p.id, ...dati } : dati); return true; });
        if (ok) { chiudi(true); await app.ricarica(); toast('Persona salvata'); }
      },
    },
  ]);
}

export function vistaPersone(app) {
  const r = app.riepilogo;
  const stat = new Map(r.persone.filter((p) => p.id).map((p) => [p.id, p]));
  const admin = app.isAdmin;
  return h('section', { class: 'pila' },
    h('div', { class: 'riga-titolo' }, h('h2', 'Persone e tariffe'),
      admin && h('button', { class: 'btn btn-primario btn-piccolo', onclick: () => modificaPersona(app) }, '+ Nuova persona')),
    h('p', { class: 'muto' }, 'I "nomi nei file" servono a riconoscere automaticamente le persone nei conteggi (es. Fra, Franci e Francy sono la stessa persona). La tariffa serve a calcolare il costo della manodopera.'),
    !admin && h('div', { class: 'avviso avviso-blu' }, 'Solo un amministratore può modificare persone e tariffe.'),
    h('div', { class: 'scheda' }, h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
      h('thead', h('tr', h('th', 'Nome'), h('th', 'Nomi nei file'), h('th', { class: 'num' }, 'Tariffa / giorno'), h('th', { class: 'num' }, 'Giornate'), h('th', { class: 'num' }, 'Costo'), admin && h('th', ''))),
      h('tbody', app.dati.persone.map((p) => {
        const s = stat.get(p.id);
        return h('tr', { class: p.attiva === false ? 'riga-spenta' : '' },
          h('td', p.nome, p.socio && badge('socio', 'ok'), p.gruppo && badge('gruppo', 'neutro'), p.attiva === false && badge('non attiva', 'neutro')),
          h('td', { class: 'muto' }, (p.alias || []).join(', ')),
          h('td', { class: 'num' }, Number(p.tariffa_giornaliera) ? euro(p.tariffa_giornaliera) : h('span', { class: 'testo-avviso' }, 'non impostata')),
          h('td', { class: 'num' }, s ? formattaGiorni(s.giornate) : '–'),
          h('td', { class: 'num' }, s ? euro(s.costo) : '–'),
          admin && h('td', { class: 'azioni-riga' },
            h('button', { class: 'btn-icona', title: 'Modifica', 'aria-label': `Modifica ${p.nome}`, onclick: () => modificaPersona(app, p) }, '✎'),
            h('button', {
              class: 'btn-icona', title: 'Elimina', 'aria-label': `Elimina ${p.nome}`,
              onclick: async (e) => {
                const testo = s ? `${p.nome} ha ${formattaGiorni(s.giornate)} registrate: le giornate resteranno ma "non associate". Conviene piuttosto disattivarla.` : `Eliminare ${p.nome}?`;
                if (!(await conferma('Eliminare la persona?', testo, 'Elimina', true))) return;
                await conAttesa(e.currentTarget, async () => { await app.store.eliminaPersona(p.id); await app.ricarica(); });
              },
            }, '🗑')));
      }))))),
  );
}
