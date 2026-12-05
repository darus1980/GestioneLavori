// Analisi dei "Conteggi" mensili (giornate in cantiere + spese materiale).
//
// Formato atteso (righe di testo estratte dal .docx):
//   ...intestazione ditta...
//   DESCRIZIONE:
//   15/07/2026   Manodopera Ale/mamma/papa/fra      1g
//   29/09/2026   Ale  Francy 1/2g                   1g     <- quantità individuale per Francy
//   TOTALE  Ale 10g  mamma 1 ½ g ...                        <- totale scritto a mano (facoltativo)
//   SPESE MATERIALE
//   Camion macerie        450,00€
//
// Il parser NON corregge nulla da solo: produce i dati così come scritti e
// un elenco di "anomalie", ognuna con una eventuale proposta di correzione
// che viene applicata solo se l'utente la approva.

export const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

/** Persone predefinite (ricavate dai conteggi di luglio-ottobre 2026). */
export const PERSONE_PREDEFINITE = [
  { nome: 'Ale', alias: ['ale', 'alessandro'], gruppo: false, socio: true },
  { nome: 'Davide', alias: ['davide'], gruppo: false, socio: true },
  // Franci e Ragazzi restano in anagrafica ma disattivati: le loro giornate non si conteggiano.
  { nome: 'Franci', alias: ['fra', 'franci', 'francy'], gruppo: false, attiva: false },
  // nei file "mamma/papa" indica Oliviero: una sola giornata anche se compaiono entrambi
  { nome: 'Oliviero', alias: ['oliviero', 'mamma', 'papa'], gruppo: false, socio: true },
  { nome: 'Ragazzi', alias: ['ragazzi', 'ragazzo'], gruppo: true, attiva: false },
  { nome: 'Besa', alias: ['besa'], gruppo: false },
  { nome: 'Leo', alias: ['leo'], gruppo: false },
];

export const CATEGORIE_SPESA = [
  { nome: 'Manodopera esterna', parole: ['ragazz', 'operai', 'manodopera', 'aiutant'] },
  { nome: 'Smaltimento macerie', parole: ['macerie', 'discarica', 'smaltim', 'cassone', 'camion'] },
  { nome: 'Noleggio e attrezzatura', parole: ['montacarich', 'betoniera', 'betomiera', 'cariola', 'carriola', 'cavallett', 'trapano', 'demolitor', 'puntell', 'noleggi', 'ponteggi', 'attrezz', 'flex', 'smerigl'] },
  { nome: 'Vitto', parole: ['pranzo', 'cena', 'pizza', 'bar ', 'colazion', 'panini'] },
  { nome: 'Materiali', parole: ['legname', 'ferramenta', 'cabassi', 'scarico', 'cemento', 'sabbia', 'mattoni', 'piastrell', 'tubi', 'cavi', 'colla', 'malta', 'gesso', 'cartongesso', 'vernic', 'pittura', 'material'] },
];
export const CATEGORIA_ALTRO = 'Altro';
export const ELENCO_CATEGORIE = [...CATEGORIE_SPESA.map((c) => c.nome), CATEGORIA_ALTRO];

// ---------------------------------------------------------------------------
// Utilità
// ---------------------------------------------------------------------------

/** Normalizza un nome per il confronto: minuscolo, senza accenti/apostrofi. */
export function normalizzaNome(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘`´'"]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pulisciRiga(s) {
  return String(s ?? '')
    .replace(/[   \t]/g, ' ')
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+$/g, '');
}

const pad = (n) => String(n).padStart(2, '0');
export const isoData = (a, m, g) => `${a}-${pad(m)}-${pad(g)}`;

export function dataValida(a, m, g) {
  if (!(m >= 1 && m <= 12 && g >= 1 && g <= 31)) return false;
  const d = new Date(Date.UTC(a, m - 1, g));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === g;
}

export function formattaData(iso) {
  if (!iso) return '—';
  const [a, m, g] = iso.split('-');
  return `${g}/${m}/${a}`;
}

export function formattaGiorni(q) {
  const n = Number(q) || 0;
  const intero = Math.floor(n + 1e-9);
  const resto = n - intero;
  if (Math.abs(resto) < 1e-9) return `${intero}g`;
  if (Math.abs(resto - 0.5) < 1e-9) return intero ? `${intero} ½g` : '½g';
  return `${n.toLocaleString('it-IT', { maximumFractionDigits: 2 })}g`;
}

/** Converte "1.234,56" / "50,00" / "50" in numero. */
export function parseImporto(s) {
  let t = String(s).replace(/\s/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function categoriaSpesa(descrizione) {
  const d = ` ${normalizzaNome(descrizione)} `;
  for (const c of CATEGORIE_SPESA) {
    if (c.parole.some((p) => d.includes(p))) return c.nome;
  }
  return CATEGORIA_ALTRO;
}

/** Ricava mese e anno dal nome del file, es. "Conteggi_Ottobre_2026.docx". */
export function meseDaNomeFile(nomeFile) {
  const n = normalizzaNome(nomeFile);
  const idx = MESI.findIndex((m) => new RegExp(`(^|[^a-z])${m}([^a-z]|$)`).test(n));
  if (idx < 0) return null;
  const anno = (n.match(/(?:^|\D)(20\d{2})(?:\D|$)/) || [])[1];
  return { mese: idx + 1, anno: anno ? Number(anno) : null };
}

// Quantità: "1g", "1/2g", "½g", "1 ½ g", "10  1/2g", "9 g"
const RE_QTA = /(?<![\p{L}\d/])(?:(\d+)\s*(1\/2|½)?|(1\/2|½))\s*g(?!\p{L})/gu;

function valoreQta(m) {
  const intero = m[1] ? Number(m[1]) : 0;
  const mezzo = m[2] || m[3] ? 0.5 : 0;
  return intero + mezzo;
}

function trovaQuantita(testo) {
  const out = [];
  for (const m of testo.matchAll(RE_QTA)) {
    out.push({ valore: valoreQta(m), inizio: m.index, fine: m.index + m[0].length });
  }
  return out;
}

const PAROLE_IGNORATE = new Set(['manodopera', 'e', 'ed', 'con', 'totale', 'tot', 'giornate', 'g']);

/** Divide un testo in nomi: "Ale/2Ragazzi", "Mamma  Papa'" ... */
function estraiNomi(testo) {
  const pezzi = testo.split(/[\/,;+&\-\s]+/).map((p) => p.trim()).filter(Boolean);
  const nomi = [];
  let numeroInSospeso = null;
  for (const p of pezzi) {
    if (/^\d+$/.test(p)) { numeroInSospeso = Number(p); continue; }
    const m = p.match(/^(\d+)(\D.*)$/);
    const nome = m ? m[2] : p;
    const numero = m ? Number(m[1]) : numeroInSospeso;
    numeroInSospeso = null;
    const norm = normalizzaNome(nome);
    if (!norm || PAROLE_IGNORATE.has(norm)) continue;
    nomi.push({ originale: nome.replace(/'+$/, "'"), norm, numero });
  }
  return nomi;
}

/** Costruisce un risolutore nome -> persona a partire dall'anagrafica. */
export function creaRisolutore(persone) {
  const mappa = new Map();
  for (const p of persone || []) {
    mappa.set(normalizzaNome(p.nome), p);
    for (const a of p.alias || []) mappa.set(normalizzaNome(a), p);
  }
  return (nome) => mappa.get(normalizzaNome(nome)) || null;
}

const chiavePersona = (personaId, norm) => (personaId ? `id:${personaId}` : `nome:${norm}`);

// ---------------------------------------------------------------------------
// Analisi principale
// ---------------------------------------------------------------------------

/**
 * @param {string[]} righeTesto   righe del documento
 * @param {object}   opzioni      { nomeFile, persone, mese: 'YYYY-MM-01' (opzionale, forza il mese) }
 */
export function analizzaConteggio(righeTesto, opzioni = {}) {
  const { nomeFile = '', persone = [] } = opzioni;
  const risolvi = creaRisolutore(persone);
  const righe = righeTesto.map(pulisciRiga);

  const giornate = [];
  const spese = [];
  const anomalie = [];
  const righeData = []; // { n, testo, g, m, a, resto }
  const totaliScritti = {};
  let sezione = 'intestazione';
  let kg = 0;
  let ks = 0;
  let ka = 0;
  const nuovaAnomalia = (a) => anomalie.push({ key: `a${++ka}`, gravita: 'avviso', proposta: { azione: 'nessuna' }, ...a });

  // 1) Classificazione delle righe -----------------------------------------
  righe.forEach((testo, n) => {
    const t = testo.trim();
    if (!t) return;
    if (/^descrizione\b/i.test(t)) { sezione = 'giornate'; return; }
    if (/^spese\b/i.test(t)) { sezione = 'spese'; return; }

    const md = t.match(/^(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{2,4})\b\s*(.*)$/);
    if (md && sezione !== 'spese') {
      sezione = 'giornate';
      let a = Number(md[3]);
      if (a < 100) a += 2000;
      righeData.push({ n, testo: t, g: Number(md[1]), m: Number(md[2]), a, resto: md[4] });
      return;
    }

    if (sezione === 'spese') {
      const mi = t.match(/^(.*?)[\s:]*(?:€\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:€|euro|eur)?\s*$/i);
      const haEuro = /€|euro|eur\b/i.test(t);
      if (mi && mi[1].trim() && (haEuro || /,\d{2}$/.test(mi[2]))) {
        const importo = parseImporto(mi[2]);
        const descrizione = mi[1].trim().replace(/\s{2,}/g, ' ');
        spese.push({ key: `s${++ks}`, descrizione, importo, categoria: categoriaSpesa(descrizione), riga_originale: t, riga_n: n });
      } else {
        nuovaAnomalia({ tipo: 'riga_non_riconosciuta', gravita: 'info', riga_originale: t, messaggio: `Riga nella sezione spese non riconosciuta (manca l'importo?): "${t}"` });
      }
      return;
    }

    if (sezione === 'giornate') {
      // riga di totale: "TOTALE Ale 10g ..." oppure "Ale 6g  Franci 1g ..."
      const qta = trovaQuantita(t);
      if (/^tot/i.test(t) || qta.length) {
        let prec = 0;
        for (const q of qta) {
          const nomi = estraiNomi(t.slice(prec, q.inizio));
          prec = q.fine;
          for (const nm of nomi) {
            const p = risolvi(nm.norm);
            const k = chiavePersona(p?.id, nm.norm);
            const prima = totaliScritti[k];
            // per un gruppo (es. "Mamma e Papà") scritto come "mamma 1½ papa 1½" si tiene il valore più alto
            totaliScritti[k] = {
              nome: p?.nome || nm.originale,
              persona_id: p?.id || null,
              quantita: prima ? Math.max(prima.quantita, q.valore) : q.valore,
              nomi_originali: [...(prima?.nomi_originali || []), nm.originale],
            };
          }
        }
        if (!qta.length) nuovaAnomalia({ tipo: 'riga_non_riconosciuta', gravita: 'info', riga_originale: t, messaggio: `Riga di totale senza quantità: "${t}"` });
        return;
      }
      nuovaAnomalia({ tipo: 'riga_non_riconosciuta', gravita: 'info', riga_originale: t, messaggio: `Riga non riconosciuta (ignorata): "${t}"` });
    }
    // sezione "intestazione": dati della ditta, ignorati
  });

  // 2) Mese di riferimento --------------------------------------------------
  let meseRif = null;
  let fonteMese = null;
  if (opzioni.mese) {
    const [a, m] = opzioni.mese.split('-').map(Number);
    meseRif = { anno: a, mese: m };
    fonteMese = 'scelto';
  } else {
    const daFile = meseDaNomeFile(nomeFile);
    const conteggio = new Map();
    for (const r of righeData) {
      const k = `${r.a}-${r.m}`;
      conteggio.set(k, (conteggio.get(k) || 0) + 1);
    }
    const [piuFrequente] = [...conteggio.entries()].sort((x, y) => y[1] - x[1]);
    const annoFreq = piuFrequente ? Number(piuFrequente[0].split('-')[0]) : new Date().getFullYear();
    const meseFreq = piuFrequente ? Number(piuFrequente[0].split('-')[1]) : new Date().getMonth() + 1;
    if (daFile) {
      meseRif = { mese: daFile.mese, anno: daFile.anno || annoFreq };
      fonteMese = 'nome del file';
    } else {
      meseRif = { mese: meseFreq, anno: annoFreq };
      fonteMese = 'date nel documento';
    }
  }
  const meseIso = isoData(meseRif.anno, meseRif.mese, 1);

  // 3) Righe giornata ---------------------------------------------------------
  const visti = new Map(); // chiavePersona|data -> key giornata
  const esclusi = {}; // nome persona disattivata -> giornate scritte e non importate
  let ultimaDataValida = null;
  righeData.forEach((r, i) => {
    const qta = trovaQuantita(r.resto);
    let qtaRiga = null;
    let corpo = r.resto;
    const ultima = qta[qta.length - 1];
    if (ultima && !r.resto.slice(ultima.fine).trim()) {
      qtaRiga = ultima.valore;
      corpo = r.resto.slice(0, ultima.inizio);
      qta.pop();
    }
    // nomi con eventuale quantità individuale ("Ale  Francy 1/2g")
    const persRiga = [];
    let prec = 0;
    const segmenti = [...qta.map((q) => ({ ...q })), { inizio: corpo.length, fine: corpo.length, valore: null }];
    for (const s of segmenti) {
      const nomi = estraiNomi(corpo.slice(prec, s.inizio));
      prec = s.fine;
      nomi.forEach((nm, j) => persRiga.push({ ...nm, qta: j === nomi.length - 1 ? s.valore : null }));
    }

    // data
    let data = null;
    if (!dataValida(r.a, r.m, r.g)) {
      nuovaAnomalia({ tipo: 'data_non_valida', gravita: 'errore', riga_originale: r.testo, messaggio: `Data non valida (${pad(r.g)}/${pad(r.m)}/${r.a}): la riga non è stata importata, inseriscila a mano.` });
      return;
    }
    data = isoData(r.a, r.m, r.g);

    if (!persRiga.length) {
      nuovaAnomalia({ tipo: 'riga_non_riconosciuta', gravita: 'avviso', riga_originale: r.testo, messaggio: `Riga del ${formattaData(data)} senza nomi di persone: ignorata.` });
      return;
    }

    const chiaviRiga = [];
    if (qtaRiga == null && persRiga.every((p) => p.qta == null)) {
      nuovaAnomalia({ tipo: 'quantita_mancante', gravita: 'avviso', riga_originale: r.testo, messaggio: `Riga del ${formattaData(data)} senza quantità: considerata 1 giornata.` });
    }

    const giaInRiga = new Map();
    for (const p of persRiga) {
      const persona = risolvi(p.norm);
      const kp = chiavePersona(persona?.id, p.norm);
      const quantita = p.qta ?? qtaRiga ?? 1;
      // persona disattivata in anagrafica: le sue giornate non si conteggiano
      if (persona && persona.attiva === false) {
        if (!giaInRiga.has(kp)) {
          esclusi[persona.nome] = (esclusi[persona.nome] || 0) + quantita;
          giaInRiga.set(kp, null);
        }
        continue;
      }
      if (giaInRiga.has(kp)) {
        if (!giaInRiga.get(kp)) continue;
        // es. "mamma/papa" per la coppia "Mamma e Papà": una sola giornata
        const g = giaInRiga.get(kp);
        g.quantita = Math.max(g.quantita, quantita);
        g.nome_originale += ` / ${p.originale}`;
        continue;
      }
      const g = {
        key: `g${++kg}`,
        data,
        persona_id: persona?.id || null,
        persona_nome: persona?.nome || null,
        nome_originale: p.originale,
        quantita,
        riga_originale: r.testo,
        riga_n: r.n,
        note: p.numero && p.numero > 1 ? `${p.numero} persone` : null,
      };
      giaInRiga.set(kp, g);
      giornate.push(g);
      chiaviRiga.push(g.key);

      if (!persona) {
        nuovaAnomalia({
          tipo: 'persona_sconosciuta', gravita: 'avviso', riga_originale: r.testo,
          messaggio: `"${p.originale}" non corrisponde a nessuna persona in anagrafica.`,
          proposta: { azione: 'associa_persona', giornate: [g.key], nome: p.originale, nome_norm: p.norm },
        });
      }
      const kd = `${kp}|${data}`;
      if (visti.has(kd)) {
        nuovaAnomalia({
          tipo: 'duplicato', gravita: 'avviso', riga_originale: r.testo,
          messaggio: `${persona?.nome || p.originale} risulta due volte il ${formattaData(data)} nello stesso file.`,
          proposta: { azione: 'rimuovi_giornate', giornate: [g.key] },
        });
      } else visti.set(kd, g.key);
    }

    // anno diverso da quello del file (es. 2016 invece di 2026)
    if (r.a !== meseRif.anno && dataValida(meseRif.anno, r.m, r.g)) {
      const nuova = isoData(meseRif.anno, r.m, r.g);
      nuovaAnomalia({
        tipo: 'anno_errato', gravita: 'avviso', riga_originale: r.testo,
        messaggio: `Anno ${r.a} diverso da quello del conteggio (${meseRif.anno}): probabile errore di battitura.`,
        proposta: { azione: 'cambia_data', giornate: chiaviRiga, da: data, nuova_data: nuova },
      });
      data = nuova; // solo per i controlli successivi, i dati restano come scritti
    }

    // mese diverso da quello del file
    const [, mm] = data.split('-').map(Number);
    if (mm !== meseRif.mese) {
      const candidata = dataValida(meseRif.anno, meseRif.mese, r.g) ? isoData(meseRif.anno, meseRif.mese, r.g) : null;
      // la correzione si propone solo se la data corretta rispetta l'ordine delle righe vicine
      const succ = righeData.slice(i + 1).find((x) => dataValida(meseRif.anno, x.m, x.g) && x.m === meseRif.mese);
      const dataSucc = succ ? isoData(meseRif.anno, succ.m, succ.g) : null;
      const coerente = candidata && (!ultimaDataValida || candidata >= ultimaDataValida) && (!dataSucc || candidata <= dataSucc);
      if (coerente) {
        nuovaAnomalia({
          tipo: 'mese_diverso', gravita: 'avviso', riga_originale: r.testo,
          messaggio: `La data ${formattaData(data)} è fuori dal mese del conteggio (${MESI[meseRif.mese - 1]}), e la sequenza delle righe fa pensare a ${formattaData(candidata)}.`,
          proposta: { azione: 'cambia_data', giornate: chiaviRiga, da: isoData(r.a, r.m, r.g), nuova_data: candidata },
        });
        ultimaDataValida = candidata;
      } else {
        nuovaAnomalia({
          tipo: 'mese_diverso', gravita: 'info', riga_originale: r.testo,
          messaggio: `La data ${formattaData(data)} è fuori dal mese del conteggio (${MESI[meseRif.mese - 1]}): normale se è un lavoro a cavallo del mese, verifica.`,
        });
      }
    } else {
      ultimaDataValida = data;
    }
  });

  for (const [nome, q] of Object.entries(esclusi)) {
    nuovaAnomalia({
      tipo: 'persona_esclusa', gravita: 'info', riga_originale: '',
      messaggio: `${nome}: ${formattaGiorni(q)} nel file non importate, perché la persona è disattivata in anagrafica.`,
    });
  }

  // 4) Confronto con il totale scritto --------------------------------------
  const totaliCalcolati = calcolaTotaliPersona(giornate);
  if (Object.keys(totaliScritti).length) {
    for (const [k, scritto] of Object.entries(totaliScritti)) {
      if (esclusi[scritto.nome] != null) continue;
      const calc = totaliCalcolati[k]?.quantita ?? 0;
      if (Math.abs(calc - scritto.quantita) > 1e-9) {
        nuovaAnomalia({
          tipo: 'totale_diverso', gravita: 'avviso',
          riga_originale: `Totale scritto: ${scritto.nomi_originali.join(' ')} ${formattaGiorni(scritto.quantita)}`,
          messaggio: `Totale scritto per ${scritto.nome}: ${formattaGiorni(scritto.quantita)}, ma sommando le righe risulta ${formattaGiorni(calc)}. Approvando si accetta il valore ricalcolato dalle righe.`,
          proposta: { azione: 'nessuna', persona: scritto.nome, scritto: scritto.quantita, calcolato: calc },
        });
      }
    }
    for (const [k, c] of Object.entries(totaliCalcolati)) {
      if (!totaliScritti[k]) {
        nuovaAnomalia({
          tipo: 'totale_diverso', gravita: 'info', riga_originale: '',
          messaggio: `${c.nome} compare nelle righe (${formattaGiorni(c.quantita)}) ma non nel totale scritto.`,
        });
      }
    }
  }

  return {
    nome_file: nomeFile,
    mese: meseIso,
    fonte_mese: fonteMese,
    giornate,
    spese,
    anomalie,
    totali_scritti: totaliScritti,
    totali_calcolati: totaliCalcolati,
    testo: righeTesto,
  };
}

/** Somma le giornate per persona (o per nome se la persona non è in anagrafica). */
export function calcolaTotaliPersona(giornate) {
  const tot = {};
  for (const g of giornate) {
    const k = chiavePersona(g.persona_id, normalizzaNome(g.nome_originale));
    tot[k] ??= { nome: g.persona_nome || g.nome_originale, persona_id: g.persona_id || null, quantita: 0 };
    tot[k].quantita += Number(g.quantita) || 0;
  }
  return tot;
}

/**
 * Confronta le giornate appena lette con quelle già salvate (altri mesi)
 * e segnala le stesse persone nello stesso giorno.
 */
export function anomalieDuplicatiEsterni(analisi, esistenti, etichettaMese = (m) => m) {
  const indice = new Map();
  for (const e of esistenti || []) {
    if (!e.persona_id) continue;
    indice.set(`${e.persona_id}|${e.data}`, e);
  }
  const out = [];
  let n = analisi.anomalie.length;
  for (const g of analisi.giornate) {
    if (!g.persona_id) continue;
    const e = indice.get(`${g.persona_id}|${g.data}`);
    if (e) {
      out.push({
        key: `a${++n}`, tipo: 'duplicato', gravita: 'avviso', riga_originale: g.riga_originale,
        messaggio: `${g.persona_nome} il ${formattaData(g.data)} è già presente nel conteggio di ${etichettaMese(e.mese)}. Se è lo stesso giorno contato due volte, approvando la riga di questo file viene rimossa.`,
        proposta: { azione: 'rimuovi_giornate', giornate: [g.key] },
      });
    }
  }
  return out;
}

export function etichettaMese(iso) {
  if (!iso) return '';
  const [a, m] = iso.split('-').map(Number);
  const nome = MESI[m - 1];
  return `${nome[0].toUpperCase()}${nome.slice(1)} ${a}`;
}
