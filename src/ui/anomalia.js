import { h, badge } from './dom.js';
import { formattaData } from '../lib/parser.js';

export const ETICHETTE_TIPO = {
  mese_diverso: 'Data fuori mese',
  anno_errato: 'Anno errato',
  totale_diverso: 'Totale diverso',
  persona_sconosciuta: 'Nome sconosciuto',
  duplicato: 'Possibile doppione',
  quantita_mancante: 'Quantità mancante',
  data_non_valida: 'Data non valida',
  riga_non_riconosciuta: 'Riga non letta',
  persona_esclusa: 'Persona esclusa',
};
const ETICHETTE_STATO = { aperta: 'Da verificare', approvata: 'Approvata', ignorata: 'Ignorata', superata: 'Risolta da altra correzione' };
const TIPO_BADGE_STATO = { aperta: 'avviso', approvata: 'ok', ignorata: 'neutro', superata: 'ok' };

/** Testo che spiega cosa succede approvando. */
export function descriviProposta(a) {
  const p = a.proposta || {};
  switch (p.azione) {
    case 'cambia_data': return `Correzione proposta: data ${formattaData(p.da)} → ${formattaData(p.nuova_data)}`;
    case 'rimuovi_giornate': return 'Correzione proposta: eliminare questa riga (conteggiata due volte)';
    case 'associa_persona': return `Correzione proposta: associare "${p.nome}" a una persona dell'anagrafica (verrà ricordato per i prossimi file)`;
    default:
      if (a.tipo === 'totale_diverso' && p.calcolato != null) return 'Approvando confermi il totale ricalcolato dalle righe (il file non viene modificato).';
      return 'Nessuna modifica automatica: solo da verificare (approvando segni "presa visione").';
  }
}

/** Selettore persona per le anomalie "nome sconosciuto". Ritorna {el, valore()} */
export function selettorePersona(a, persone) {
  const p = a.proposta || {};
  const nuovo = h('input', { type: 'text', class: 'input-piccolo', value: p.nome || '', placeholder: 'Nome nuova persona', 'aria-label': 'Nome della nuova persona' });
  const sel = h('select', { 'aria-label': `Persona da associare a ${p.nome}` },
    h('option', { value: '__nuova' }, '➕ Nuova persona…'),
    persone.map((x) => h('option', { value: x.id, selected: x.id === p.persona_id }, x.nome)));
  if (!p.persona_id) sel.value = '__nuova';
  const aggiorna = () => { nuovo.hidden = sel.value !== '__nuova'; };
  sel.addEventListener('change', aggiorna);
  aggiorna();
  return {
    el: h('div', { class: 'riga-controlli' }, sel, nuovo),
    valore: () => ({
      azione: 'associa_persona', nome: p.nome, nome_norm: p.nome_norm,
      ...(sel.value === '__nuova' ? { nuova_persona: nuovo.value.trim() } : { persona_id: sel.value }),
    }),
    onChange: (fn) => { sel.addEventListener('change', fn); nuovo.addEventListener('input', fn); },
  };
}

/**
 * @param a        anomalia
 * @param opzioni  { persone, isAdmin, anteprima: {approva, onToggle, onProposta}, onApprova, onIgnora, onRiapri, contesto }
 */
export function vistaAnomalia(a, opzioni) {
  const { persone = [], isAdmin, anteprima, contesto } = opzioni;
  const haProposta = a.proposta && a.proposta.azione && a.proposta.azione !== 'nessuna';
  const sel = a.tipo === 'persona_sconosciuta' && (anteprima || a.stato === 'aperta') ? selettorePersona(a, persone) : null;

  const controlli = [];
  if (anteprima) {
    if (isAdmin && (haProposta || a.gravita !== 'info')) {
      const chk = h('input', { type: 'checkbox', checked: anteprima.approva, onchange: (e) => anteprima.onToggle(e.target.checked) });
      controlli.push(h('label', { class: 'check' }, chk, haProposta ? ' Approva la correzione al salvataggio' : ' Segna come verificata'));
      if (sel) sel.onChange(() => anteprima.onProposta(sel.valore()));
      if (sel) anteprima.onProposta(sel.valore());
    } else if (!isAdmin && haProposta) {
      controlli.push(h('small', { class: 'muto' }, 'Un amministratore potrà approvare la correzione dopo il salvataggio.'));
    }
  } else if (a.stato === 'aperta' && isAdmin) {
    controlli.push(
      h('button', { class: 'btn btn-piccolo btn-primario', onclick: (e) => opzioni.onApprova(e.currentTarget, sel ? sel.valore() : null) }, haProposta ? 'Approva e correggi' : 'Presa visione'),
      h('button', { class: 'btn btn-piccolo', onclick: (e) => opzioni.onIgnora(e.currentTarget) }, 'Ignora'),
    );
  } else if (a.stato === 'ignorata' && isAdmin) {
    controlli.push(h('button', { class: 'btn btn-piccolo', onclick: (e) => opzioni.onRiapri(e.currentTarget) }, 'Riapri'));
  }

  return h('div', { class: `anomalia anomalia-${a.gravita} ${a.stato && a.stato !== 'aperta' ? 'anomalia-chiusa' : ''}` },
    h('div', { class: 'anomalia-testa' },
      badge(ETICHETTE_TIPO[a.tipo] || a.tipo, a.gravita === 'errore' ? 'errore' : a.gravita === 'info' ? 'info' : 'avviso'),
      contesto && h('span', { class: 'muto' }, contesto),
      a.stato && !anteprima && badge(ETICHETTE_STATO[a.stato] || a.stato, TIPO_BADGE_STATO[a.stato])),
    h('p', { class: 'anomalia-msg' }, a.messaggio),
    a.riga_originale && h('pre', { class: 'riga-originale', title: 'Testo originale nel file' }, a.riga_originale.replace(/\s{3,}/g, '   ')),
    (a.stato === 'aperta' || anteprima) && h('p', { class: 'anomalia-proposta' }, descriviProposta(a)),
    a.stato && a.stato !== 'aperta' && a.risolta_da && h('small', { class: 'muto' }, `da ${a.risolta_da} il ${new Date(a.risolta_il).toLocaleString('it-IT')}`),
    sel && isAdmin && sel.el,
    controlli.length > 0 && h('div', { class: 'riga-controlli' }, controlli),
  );
}
