// Estrae i paragrafi di testo da un file .docx (Word).
// Funziona sia nel browser sia in Node: riceve un ArrayBuffer/Uint8Array/Buffer.
import JSZip from 'jszip';

const ENTITA = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodifica(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return ENTITA[e] ?? m;
  });
}

/**
 * Converte l'XML di word/document.xml in un array di righe (una per paragrafo).
 * - gestisce paragrafi annidati (caselle di testo): il testo va al paragrafo più interno;
 * - ignora i contenuti <mc:Fallback> (duplicati delle caselle di testo);
 * - <w:tab/> diventa spazio, <w:br/> va a capo dentro lo stesso paragrafo.
 */
export function paragrafiDaXml(xml) {
  const righe = [];
  const pila = [];
  let fallback = 0;
  const re = /<(\/?)([\w:]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  let inTesto = false;
  while ((m = re.exec(xml))) {
    if (m[5] !== undefined) {
      if (inTesto && !fallback && pila.length) pila[pila.length - 1] += decodifica(m[5]);
      continue;
    }
    const chiusura = m[1] === '/';
    const nome = m[2];
    const autochiuso = m[4] === '/';
    if (nome === 'mc:Fallback') {
      if (chiusura) fallback = Math.max(0, fallback - 1);
      else if (!autochiuso) fallback++;
      continue;
    }
    if (fallback) continue;
    if (nome === 'w:p') {
      if (autochiuso) righe.push('');
      else if (!chiusura) pila.push('');
      else if (pila.length) righe.push(pila.pop());
    } else if (nome === 'w:t') {
      inTesto = !chiusura && !autochiuso;
    } else if ((nome === 'w:tab' || nome === 'w:br' || nome === 'w:cr') && pila.length) {
      pila[pila.length - 1] += nome === 'w:tab' ? '    ' : '\n';
    }
  }
  return righe.flatMap((r) => r.split('\n'));
}

/** Legge un .docx e restituisce le righe di testo del corpo del documento. */
export async function estraiRigheDocx(dati) {
  const zip = await JSZip.loadAsync(dati);
  const file = zip.file('word/document.xml');
  if (!file) throw new Error('Il file non sembra un documento Word (.docx) valido.');
  const xml = await file.async('string');
  return paragrafiDaXml(xml);
}
