import { h, scaricaTesto, scaricaBlob, conAttesa, toast } from './dom.js';
import { euro, creaCsv, nomePersona, passoTondo } from '../lib/calcoli.js';
import { etichettaMese, formattaGiorni, formattaData } from '../lib/parser.js';

function kpi(titolo, valore, nota) {
  return h('div', { class: 'kpi' }, h('div', { class: 'kpi-titolo' }, titolo), h('div', { class: 'kpi-valore' }, valore), nota && h('div', { class: 'kpi-nota' }, nota));
}

/** Grafico a barre impilate (manodopera + spese) per mese, in SVG. */
function graficoMensile(mesi) {
  if (!mesi.length) return null;
  const tacche = 4;
  const passoAsse = passoTondo(Math.max(...mesi.map((m) => m.totale), 1) / tacche);
  const max = passoAsse * tacche;
  const W = mesi.length <= 6 ? 480 : 640; const H = 220; const sx = 50; const base = H - 28; const alt = base - 12;
  const passo = (W - sx - 8) / mesi.length;
  const larg = Math.min(56, passo * 0.6);
  const ns = 'http://www.w3.org/2000/svg';
  const s = (tag, attrs, testo) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (testo != null) el.textContent = testo;
    return el;
  };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'grafico', role: 'img', 'aria-label': 'Costi per mese: manodopera e spese' });
  for (let i = 0; i <= tacche; i++) {
    const v = passoAsse * i;
    const y = base - (v / max) * alt;
    svg.append(s('line', { x1: sx, x2: W - 8, y1: y, y2: y, class: 'griglia' }));
    svg.append(s('text', { x: sx - 6, y: y + 4, class: 'asse', 'text-anchor': 'end' }, v >= 1000 ? `${(v / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 })}k` : Math.round(v)));
  }
  mesi.forEach((m, i) => {
    const x = sx + passo * i + (passo - larg) / 2;
    const hm = (m.manodopera / max) * alt;
    const hs = (m.spese / max) * alt;
    const g = s('g', {});
    g.append(s('title', {}, `${etichettaMese(m.mese)}\nManodopera: ${euro(m.manodopera)}\nSpese: ${euro(m.spese)}\nTotale: ${euro(m.totale)}`));
    if (hm > 0) g.append(s('rect', { x, y: base - hm, width: larg, height: hm, class: 'barra-mano', rx: 2 }));
    if (hs > 0) g.append(s('rect', { x, y: base - hm - hs - (hm > 0 ? 2 : 0), width: larg, height: hs, class: 'barra-spese', rx: 2 }));
    g.append(s('text', { x: x + larg / 2, y: H - 10, class: 'asse', 'text-anchor': 'middle' }, etichettaMese(m.mese).slice(0, 3) + ' ' + m.mese.slice(2, 4)));
    svg.append(g);
  });
  return h('div', { class: 'scheda' },
    h('div', { class: 'scheda-testa' }, h('h3', 'Costi per mese'),
      h('div', { class: 'legenda' }, h('span', h('i', { class: 'leg-mano' }), 'Manodopera'), h('span', h('i', { class: 'leg-spese' }), 'Spese'))),
    svg);
}

/** Un unico file Excel con riepilogo, giornate, spese e pagamenti tra soci. */
export function esportaExcel(app, bottone) {
  return conAttesa(bottone, async () => {
    const [{ creaXlsx }, { fogliCantiere }] = await Promise.all([import('../lib/xlsx.js'), import('../lib/esporta.js')]);
    const blob = await creaXlsx(fogliCantiere(app.dati, app.riepilogo));
    scaricaBlob(`cantiere_archinti_${new Date().toISOString().slice(0, 10)}.xlsx`, blob);
    toast('File Excel scaricato');
  });
}

export function esportaGiornate(app) {
  const pb = new Map(app.dati.persone.map((p) => [p.id, p]));
  const righe = [...app.dati.giornate].sort((a, b) => a.data.localeCompare(b.data)).map((g) => {
    const p = pb.get(g.persona_id);
    const q = Number(g.quantita);
    return [etichettaMese(g.mese), formattaData(g.data), nomePersona(g, pb), q, Number(p?.tariffa_giornaliera) || 0, Math.round(q * (Number(p?.tariffa_giornaliera) || 0) * 100) / 100, g.note || '', g.riga_originale || ''];
  });
  scaricaTesto('giornate_cantiere_archinti.csv', creaCsv(['Mese conteggio', 'Data', 'Persona', 'Giornate', 'Tariffa €/g', 'Costo €', 'Note', 'Riga originale'], righe));
}

export function esportaSpese(app) {
  const righe = [...app.dati.spese].sort((a, b) => a.mese.localeCompare(b.mese)).map((s) => [etichettaMese(s.mese), s.data ? formattaData(s.data) : '', s.descrizione, s.categoria || '', Number(s.importo), s.note || '']);
  scaricaTesto('spese_cantiere_archinti.csv', creaCsv(['Mese', 'Data', 'Descrizione', 'Categoria', 'Importo €', 'Note'], righe));
}

function esportaRiepilogo(r) {
  const righe = r.mesi.map((m) => [etichettaMese(m.mese), m.giornate, m.manodopera, m.spese, m.totale]);
  righe.push(['TOTALE', r.totali.giornate, r.totali.manodopera, r.totali.spese, r.totali.totale]);
  scaricaTesto('riepilogo_cantiere_archinti.csv', creaCsv(['Mese', 'Giornate', 'Manodopera €', 'Spese €', 'Totale €'], righe));
}

export function vistaRiepilogo(app) {
  const r = app.riepilogo;
  const vuoto = !r.mesi.length;
  if (vuoto) {
    return h('section', { class: 'vuoto' },
      h('h2', 'Nessun dato ancora'),
      h('p', 'Carica i file mensili dei conteggi (.docx) per iniziare: giornate e spese verranno lette automaticamente.'),
      app.puoScrivere && h('button', { class: 'btn btn-primario', onclick: () => app.naviga('importa') }, 'Importa i conteggi'));
  }

  const avvisi = [];
  if (r.anomalieAperte) {
    avvisi.push(h('div', { class: 'avviso avviso-giallo' }, `Ci sono ${r.anomalieAperte} segnalazioni da verificare nei file importati. `,
      h('a', { href: '#/anomalie' }, 'Vai alle segnalazioni →')));
  }
  if (r.tariffeMancanti.length) {
    avvisi.push(h('div', { class: 'avviso avviso-blu' }, `Tariffa giornaliera non impostata per: ${r.tariffeMancanti.join(', ')}. Il costo della manodopera per queste persone è 0 €. `,
      h('a', { href: '#/persone' }, 'Imposta le tariffe →')));
  }

  const colMesi = r.mesi.map((m) => m.mese);
  return h('section', { class: 'pila' },
    avvisi,
    h('div', { class: 'riga-titolo' }, h('h2', 'Riepilogo'),
      h('button', { class: 'btn btn-primario btn-piccolo', onclick: (e) => esportaExcel(app, e.currentTarget) }, '⬇ Esporta tutto in Excel')),
    h('div', { class: 'kpi-griglia' },
      kpi('Totale cantiere', euro(r.totali.totale), `${r.mesi.length} mesi`),
      kpi('Manodopera', euro(r.totali.manodopera), `${formattaGiorni(r.totali.giornate)} lavorate`),
      kpi('Spese', euro(r.totali.spese), `${app.dati.spese.length} ${app.dati.spese.length === 1 ? 'voce' : 'voci'}`),
      kpi('Persone', String(r.persone.length), r.persone.slice(0, 3).map((p) => p.nome).join(', '))),
    graficoMensile(r.mesi),

    h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Per mese'),
        h('div', { class: 'azioni' },
          h('button', { class: 'btn btn-piccolo', onclick: () => esportaRiepilogo(r) }, '⬇ Riepilogo CSV'),
          h('button', { class: 'btn btn-piccolo', onclick: () => esportaGiornate(app) }, '⬇ Giornate CSV'),
          h('button', { class: 'btn btn-piccolo', onclick: () => esportaSpese(app) }, '⬇ Spese CSV'))),
      h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Mese'), h('th', { class: 'num' }, 'Giornate'), h('th', { class: 'num' }, 'Manodopera'), h('th', { class: 'num' }, 'Spese'), h('th', { class: 'num' }, 'Totale'), h('th', ''))),
        h('tbody', r.mesi.map((m) => h('tr', { class: 'cliccabile', onclick: () => app.naviga('mesi', m.mese.slice(0, 7)) },
          h('td', h('a', { href: `#/mesi/${m.mese.slice(0, 7)}` }, etichettaMese(m.mese))),
          h('td', { class: 'num' }, formattaGiorni(m.giornate)),
          h('td', { class: 'num' }, euro(m.manodopera)),
          h('td', { class: 'num' }, euro(m.spese)),
          h('td', { class: 'num forte' }, euro(m.totale)),
          h('td', m.anomalieAperte ? h('span', { class: 'badge badge-avviso', title: 'Segnalazioni da verificare' }, `⚠ ${m.anomalieAperte}`) : '')))),
        h('tfoot', h('tr', h('th', 'Totale'), h('th', { class: 'num' }, formattaGiorni(r.totali.giornate)), h('th', { class: 'num' }, euro(r.totali.manodopera)), h('th', { class: 'num' }, euro(r.totali.spese)), h('th', { class: 'num' }, euro(r.totali.totale)), h('th', '')))))),

    h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Giornate per persona')),
      h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Persona'), colMesi.map((m) => h('th', { class: 'num' }, etichettaMese(m).slice(0, 3))), h('th', { class: 'num' }, 'Totale'), h('th', { class: 'num' }, 'Tariffa'), h('th', { class: 'num' }, 'Costo'))),
        h('tbody', r.persone.map((p) => h('tr',
          h('td', p.associata ? p.nome : h('span', { class: 'testo-avviso' }, p.nome)),
          colMesi.map((m) => h('td', { class: 'num' }, p.perMese.get(m) ? formattaGiorni(p.perMese.get(m)) : '–')),
          h('td', { class: 'num forte' }, formattaGiorni(p.giornate)),
          h('td', { class: 'num muto' }, p.tariffa ? euro(p.tariffa) : '—'),
          h('td', { class: 'num' }, euro(p.costo)))))))),

    h('div', { class: 'scheda' },
      h('div', { class: 'scheda-testa' }, h('h3', 'Spese per categoria')),
      h('div', { class: 'tabella-scroll' }, h('table', { class: 'tabella' },
        h('thead', h('tr', h('th', 'Categoria'), colMesi.map((m) => h('th', { class: 'num' }, etichettaMese(m).slice(0, 3))), h('th', { class: 'num' }, 'Totale'), h('th', { class: 'num' }, '%'))),
        h('tbody', r.categorie.map((c) => h('tr',
          h('td', c.categoria),
          colMesi.map((m) => h('td', { class: 'num' }, c.perMese.get(m) ? euro(c.perMese.get(m)) : '–')),
          h('td', { class: 'num forte' }, euro(c.totale)),
          h('td', { class: 'num muto' }, r.totali.spese ? `${Math.round((c.totale / r.totali.spese) * 100)}%` : '–')))))),
    ),
  );
}
