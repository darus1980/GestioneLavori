import { h, svuota, conferma, conAttesa, toast } from './dom.js';

const RUOLI = {
  admin: 'Amministratore — tutto, compresa l\'approvazione delle correzioni, tariffe e membri',
  editor: 'Editor — importa file e modifica giornate/spese',
  lettore: 'Lettore — sola consultazione',
};

export function vistaMembri(app) {
  const contenitore = h('section', { class: 'pila' }, h('p', { class: 'muto' }, 'Caricamento…'));
  const carica = async () => {
    let membri = [];
    try { membri = await app.store.membri(); } catch (e) { toast(e.message, 'errore'); }
    const email = h('input', { type: 'email', required: true, placeholder: 'email@esempio.it', 'aria-label': 'Email del nuovo membro' });
    const nome = h('input', { type: 'text', placeholder: 'Nome (facoltativo)', 'aria-label': 'Nome' });
    const ruolo = h('select', { 'aria-label': 'Ruolo' }, Object.entries(RUOLI).map(([k, v]) => h('option', { value: k, selected: k === 'lettore' }, v.split(' — ')[0])));
    const form = h('form', {
      class: 'riga-controlli',
      onsubmit: async (e) => {
        e.preventDefault();
        await conAttesa(form.querySelector('button'), async () => {
          await app.store.salvaMembro({ email: email.value, nome: nome.value || null, ruolo: ruolo.value });
          toast('Membro salvato');
          carica();
        });
      },
    }, email, nome, ruolo, h('button', { class: 'btn btn-primario btn-piccolo', type: 'submit' }, 'Aggiungi'));

    svuota(contenitore,
      h('h2', 'Membri'),
      h('p', { class: 'muto' }, 'Solo le email in questo elenco possono vedere e usare i dati del cantiere. La persona deve poi registrarsi nell\'app con la stessa email.'),
      h('ul', { class: 'lista-semplice' }, Object.entries(RUOLI).map(([, v]) => h('li', { class: 'muto' }, v))),
      h('div', { class: 'scheda' }, h('h3', 'Aggiungi o modifica'), form),
      h('div', { class: 'scheda' }, h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Email'), h('th', 'Nome'), h('th', 'Ruolo'), h('th', ''))),
        h('tbody', membri.map((m) => h('tr',
          h('td', m.email, m.email === app.sessione?.email && h('small', { class: 'muto' }, ' (tu)')),
          h('td', m.nome || ''),
          h('td', h('select', {
            'aria-label': `Ruolo di ${m.email}`, disabled: m.email === app.sessione?.email,
            onchange: async (e) => conAttesa(null, async () => { await app.store.salvaMembro({ ...m, ruolo: e.target.value }); toast('Ruolo aggiornato'); }),
          }, Object.keys(RUOLI).map((k) => h('option', { value: k, selected: k === m.ruolo }, k)))),
          h('td', { class: 'azioni-riga' }, m.email !== app.sessione?.email && h('button', {
            class: 'btn-icona', title: 'Rimuovi', 'aria-label': `Rimuovi ${m.email}`,
            onclick: async (e) => {
              if (!(await conferma('Rimuovere il membro?', `${m.email} non potrà più accedere ai dati.`, 'Rimuovi', true))) return;
              await conAttesa(e.currentTarget, async () => { await app.store.eliminaMembro(m.email); carica(); });
            },
          }, '🗑')))))))));
  };
  carica();
  return contenitore;
}
