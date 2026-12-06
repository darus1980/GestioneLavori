// Piccoli strumenti per costruire l'interfaccia senza framework.

/** h('div', {class: 'x', onclick: fn}, 'testo', figlio, [altri]) */
export function h(tag, attrs, ...figli) {
  const el = document.createElement(tag);
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    figli.unshift(attrs);
    attrs = null;
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'value' && 'value' in el) el.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  aggiungi(el, figli);
  return el;
}

function aggiungi(el, figli) {
  for (const f of figli.flat(Infinity)) {
    if (f == null || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
}

export function svuota(el, ...figli) {
  el.replaceChildren();
  aggiungi(el, figli);
  return el;
}

let contenitoreToast;
export function toast(messaggio, tipo = 'ok') {
  contenitoreToast ||= document.body.appendChild(h('div', { class: 'toast-area', role: 'status', 'aria-live': 'polite' }));
  const t = h('div', { class: `toast toast-${tipo}` }, messaggio);
  contenitoreToast.append(t);
  setTimeout(() => t.classList.add('via'), tipo === 'errore' ? 7000 : 3500);
  setTimeout(() => t.remove(), tipo === 'errore' ? 7600 : 4100);
}

/** Finestra modale. contenuto: Node; azioni: [{testo, classe, onclick(chiudi)}] */
export function modale(titolo, contenuto, azioni = []) {
  return new Promise((risolvi) => {
    const sfondo = h('div', { class: 'modale-sfondo' });
    const chiudi = (v) => { sfondo.remove(); document.removeEventListener('keydown', esc); risolvi(v); };
    const esc = (e) => { if (e.key === 'Escape') chiudi(null); };
    document.addEventListener('keydown', esc);
    sfondo.addEventListener('mousedown', (e) => { if (e.target === sfondo) chiudi(null); });
    const box = h('div', { class: 'modale', role: 'dialog', 'aria-modal': 'true', 'aria-label': titolo },
      h('div', { class: 'modale-testa' }, h('h3', titolo), h('button', { class: 'btn-icona', 'aria-label': 'Chiudi', onclick: () => chiudi(null) }, '×')),
      h('div', { class: 'modale-corpo' }, contenuto),
      h('div', { class: 'modale-azioni' },
        azioni.filter(Boolean).map((a) => h('button', { class: `btn ${a.classe || ''}`, type: a.tipo || 'button', onclick: () => a.onclick ? a.onclick(chiudi) : chiudi(a.valore ?? true) }, a.testo))),
    );
    sfondo.append(box);
    document.body.append(sfondo);
    box.querySelector('input, select, textarea, .btn-primario')?.focus();
  });
}

export async function conferma(titolo, testo, testoOk = 'Conferma', pericolo = false) {
  return !!(await modale(titolo, h('p', testo), [
    { testo: 'Annulla', valore: false },
    { testo: testoOk, classe: pericolo ? 'btn-pericolo' : 'btn-primario', valore: true },
  ]));
}

/** Esegue un'azione asincrona disabilitando il pulsante e mostrando gli errori. */
export async function conAttesa(bottone, fn) {
  const testo = bottone?.textContent;
  if (bottone) { bottone.disabled = true; bottone.textContent = 'Attendere…'; }
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    toast(e.message || String(e), 'errore');
    return undefined;
  } finally {
    if (bottone && bottone.isConnected) { bottone.disabled = false; bottone.textContent = testo; }
  }
}

/** Scarica un Blob già pronto (es. file Excel). */
export function scaricaBlob(nomeFile, blob) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nomeFile });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function scaricaTesto(nomeFile, testo, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([testo], { type: tipo }));
  const a = h('a', { href: url, download: nomeFile });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function campo(etichetta, input, aiuto) {
  return h('label', { class: 'campo' }, h('span', { class: 'campo-etichetta' }, etichetta), input, aiuto && h('small', { class: 'campo-aiuto' }, aiuto));
}

export function badge(testo, tipo = '') {
  return h('span', { class: `badge ${tipo ? `badge-${tipo}` : ''}` }, testo);
}
